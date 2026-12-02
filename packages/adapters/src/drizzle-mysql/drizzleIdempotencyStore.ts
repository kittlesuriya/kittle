import {
  getTableColumns,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm"
import type { AnyMySqlTable } from "drizzle-orm/mysql-core"
import type {
  ClaimedPendingInvalidation,
  IdempotencyAcquireResult,
  IdempotencyCompletion,
  IdempotencyCommitItem,
  IdempotencyFinalizationPort,
  IdempotencyRequest,
  PersistenceProvider,
  TransactionalIdempotencyPort,
} from "kittle-core/ports"
import { ConflictError } from "kittle-core/domain"
import type { DrizzleSessionLike } from "./drizzleRepository"
import { getAffectedRows } from "./mysqlUtils"
import { getDrizzleSession } from "./drizzlePersistenceProvider"

const DEFAULT_LEASE_DURATION_MS = 30_000
const MIN_LEASE_DURATION_MS = 1
const MAX_LEASE_DURATION_MS = 24 * 60 * 60 * 1_000
const MAX_MYSQL_SCOPE_LENGTH = 191
const UTF8_ENCODER = new TextEncoder()

async function boundMySqlScope(scope: string): Promise<string> {
  if (scope.length <= MAX_MYSQL_SCOPE_LENGTH) return scope
  const digest = await crypto.subtle.digest(
    "SHA-256",
    UTF8_ENCODER.encode(`mysql-idempotency-scope:v1\0${scope}`)
  )
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
  return `mysql-idempotency-scope:v1:${hex}`
}

function findMysqlProperty(
  error: unknown,
  property: "code" | "constraint"
): string | undefined {
  let current: unknown = error
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && property in current) {
      const value = (current as Record<string, unknown>)[property]
      if (typeof value === "string") return value
    }
    current =
      typeof current === "object" && "cause" in current
        ? (current as { cause?: unknown }).cause
        : undefined
  }
  return undefined
}

function reservationIdentityPredicate(
  rows: Record<string, unknown>[],
  columns: Record<string, AnyColumn>
): SQL<unknown> {
  return sql`(${sql.join(
    rows.map(
      (row) =>
        sql`(${columns.scope} = ${row.scope} AND ${columns.key} = ${row.key} AND ${columns.token} = ${row.token})`
    ),
    sql` OR `
  )})`
}

function reservationIdentityKey(row: Record<string, unknown>): string {
  return JSON.stringify([row.scope, row.key, row.token]) ?? "[]"
}

export class DrizzleMySqlIdempotencyStore<TResult>
  implements
    TransactionalIdempotencyPort<TResult>,
    IdempotencyFinalizationPort<TResult>
{
  private readonly columns: Record<string, AnyColumn>

  constructor(
    private readonly db: DrizzleSessionLike,
    private readonly table: AnyMySqlTable
  ) {
    this.columns = getTableColumns(table)
  }

  async acquire(
    request: IdempotencyRequest
  ): Promise<IdempotencyAcquireResult<TResult>> {
    const leaseDurationMs = validateLeaseDuration(request.leaseDurationMs)
    const scopedRequest = {
      ...request,
      scope: await boundMySqlScope(request.scope),
    }
    const token = crypto.randomUUID()
    try {
      await this.db.insert(this.table).values({
        id: crypto.randomUUID(),
        scope: scopedRequest.scope,
        key: scopedRequest.key,
        fingerprint: scopedRequest.fingerprint,
        token,
        status: "in-progress",
        result: null,
      })
      return { outcome: "acquired", token }
    } catch (error) {
      const errorCode = findMysqlProperty(error, "code")
      if (errorCode !== "ER_DUP_ENTRY" && errorCode !== "23505") throw error
      const [existing] = await this.db
        .select()
        .from(this.table)
        .where(
          sql`${this.columns.scope} = ${scopedRequest.scope} AND ${this.columns.key} = ${scopedRequest.key}`
        )
        .limit(1)
      const row = existing as Record<string, unknown> | undefined
      if (!row) throw error
      let resolved: IdempotencyAcquireResult<TResult> | undefined
      try {
        resolved = resolveExisting<TResult>(
          scopedRequest,
          row,
          leaseDurationMs
        )
      } catch (error) {
        await this.db
          .update(this.table)
          .set({ status: "poisoned" })
          .where(
            sql`${this.columns.scope} = ${row.scope} AND ${this.columns.key} = ${row.key} AND ${this.columns.token} = ${row.token} AND ${this.columns.status} = 'business-committed'`
          )
        throw error
      }
      if (resolved) return resolved
      return this.takeoverOrRecheck(scopedRequest, leaseDurationMs)
    }
  }

  private async takeoverOrRecheck(
    request: IdempotencyRequest,
    leaseDurationMs: number
  ): Promise<IdempotencyAcquireResult<TResult>> {
    const takeoverToken = crypto.randomUUID()
    const updated = await this.db
      .update(this.table)
      .set({
        token: takeoverToken,
        createdAt: sql`NOW()`,
      })
      .where(
        sql`${this.columns.scope} = ${request.scope} AND ${this.columns.key} = ${request.key} AND ${this.columns.fingerprint} = ${request.fingerprint} AND ${this.columns.status} = 'in-progress' AND ${this.columns.createdAt} < NOW() - INTERVAL ${leaseDurationMs} MILLISECOND`
      )
    if (getAffectedRows(updated) === 1)
      return { outcome: "acquired", token: takeoverToken }
    const [current] = await this.db
      .select()
      .from(this.table)
      .where(
        sql`${this.columns.scope} = ${request.scope} AND ${this.columns.key} = ${request.key}`
      )
      .limit(1)
    const currentRow = current as Record<string, unknown> | undefined
    if (!currentRow) return { outcome: "in-progress" }
    try {
      return (
        resolveExisting<TResult>(request, currentRow, leaseDurationMs) ?? {
          outcome: "in-progress",
        }
      )
    } catch (error) {
      await this.db
        .update(this.table)
        .set({ status: "poisoned" })
        .where(
          sql`${this.columns.scope} = ${currentRow.scope} AND ${this.columns.key} = ${currentRow.key} AND ${this.columns.token} = ${currentRow.token} AND ${this.columns.status} = 'business-committed'`
        )
      throw error
    }
  }

  async renew(lease: {
    scope: string
    key: string
    fingerprint: string
    token: string
    leaseDurationMs?: number
  }): Promise<void> {
    validateLeaseDuration(lease.leaseDurationMs)
    const scope = await boundMySqlScope(lease.scope)
    const updated = await this.db
      .update(this.table)
      .set({ createdAt: sql`NOW()` })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${lease.key} AND ${this.columns.fingerprint} = ${lease.fingerprint} AND ${this.columns.token} = ${lease.token} AND ${this.columns.status} = 'in-progress'`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error("Idempotency lease renewal lost ownership")
  }

  async markCommittedInTransaction(
    completion: IdempotencyCommitItem,
    persistence: PersistenceProvider
  ): Promise<void> {
    const session = getDrizzleSession(persistence)
    const scope = await boundMySqlScope(completion.scope)
    const updated = await session
      .update(this.table)
      .set({
        status: "business-committed",
        result: null,
        resourceEntity: completion.resource?.entity ?? null,
        resourceId: completion.resource?.id ?? null,
        resourceVersion:
          completion.resource?.version == null
            ? null
            : encodeResourceVersion(completion.resource.version),
        pendingInvalidations: serializeInvalidations(completion.invalidations),
        completedAt: sql`NOW()`,
      })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${completion.key} AND ${this.columns.fingerprint} = ${completion.fingerprint} AND ${this.columns.token} = ${completion.token} AND ${this.columns.status} = 'in-progress'`
      )
    if (getAffectedRows(updated) !== 1) {
      throw new ConflictError(
        "Idempotency ownership was lost before the mutation committed"
      )
    }
  }

  async findCommittedWithPendingInvalidations(
    limit = 100
  ): Promise<import("kittle-core/ports").PendingInvalidation[]> {
    const rows = await this.db
      .select()
      .from(this.table)
      .where(
        sql`${this.columns.status} = 'business-committed' AND ${this.columns.pendingInvalidations} IS NOT NULL`
      )
      .limit(limit)
    const pending: import("kittle-core/ports").PendingInvalidation[] = []
    for (const rawRow of rows) {
      const row = rawRow as Record<string, unknown>
      try {
        pending.push({
          scope: row.scope as string,
          key: row.key as string,
          fingerprint: row.fingerprint as string,
          token: row.token as string,
          invalidations: parseInvalidations(row.pendingInvalidations),
          result:
            typeof row.result === "string"
              ? (() => {
                  try {
                    return JSON.parse(row.result) as unknown
                  } catch {
                    return null
                  }
                })()
              : null,
        })
      } catch {
        await this.db
          .update(this.table)
          .set({ status: "poisoned" })
          .where(
            sql`${this.columns.scope} = ${row.scope} AND ${this.columns.key} = ${row.key} AND ${this.columns.token} = ${row.token} AND ${this.columns.status} = 'business-committed'`
          )
      }
    }
    return pending
  }

  async claimPendingInvalidations(args: {
    limit?: number
    claimOwner: string
    leaseMs: number
    claimToken?: string
  }): Promise<ClaimedPendingInvalidation[]> {
    const leaseMs = validateLeaseDuration(args.leaseMs)
    const limit = Math.min(args.limit ?? 100, 100)
    if (!args.claimOwner || typeof args.claimOwner !== "string")
      throw new Error("claimOwner is required")
    const claimToken = args.claimToken ?? crypto.randomUUID()
    const rows = await this.db
      .select()
      .from(this.table)
      .where(
        sql`${this.columns.status} = 'business-committed' AND ${this.columns.pendingInvalidations} IS NOT NULL AND (${this.columns.finalizerClaimExpiresAt} IS NULL OR ${this.columns.finalizerClaimExpiresAt} < NOW())`
      )
      .limit(limit)
    const candidates: Array<{
      row: Record<string, unknown>
      invalidations: string[]
      result: unknown
    }> = []
    const malformedRows: Record<string, unknown>[] = []

    for (const rawRow of rows) {
      const row = rawRow as Record<string, unknown>
      try {
        const invalidations = parseInvalidations(row.pendingInvalidations)
        const result: unknown =
          typeof row.result === "string"
            ? (() => {
                try {
                  return JSON.parse(row.result) as unknown
                } catch {
                  return null
                }
              })()
            : null
        candidates.push({ row, invalidations, result })
      } catch {
        malformedRows.push(row)
      }
    }

    if (malformedRows.length > 0) {
      const malformedMatch = reservationIdentityPredicate(
        malformedRows,
        this.columns
      )
      await this.db
        .update(this.table)
        .set({ status: "poisoned" })
        .where(
          sql`${this.columns.status} = 'business-committed' AND ${this.columns.pendingInvalidations} IS NOT NULL AND (${this.columns.finalizerClaimExpiresAt} IS NULL OR ${this.columns.finalizerClaimExpiresAt} < NOW()) AND ${malformedMatch}`
        )
    }

    if (candidates.length === 0) return []

    const candidateMatch = reservationIdentityPredicate(
      candidates.map((candidate) => candidate.row),
      this.columns
    )
    const updated = await this.db
      .update(this.table)
      .set({
        finalizerClaimOwner: args.claimOwner,
        finalizerClaimToken: claimToken,
        finalizerClaimExpiresAt: sql`NOW() + INTERVAL ${leaseMs} MILLISECOND`,
      })
      .where(
        sql`${this.columns.status} = 'business-committed' AND ${this.columns.pendingInvalidations} IS NOT NULL AND (${this.columns.finalizerClaimExpiresAt} IS NULL OR ${this.columns.finalizerClaimExpiresAt} < NOW()) AND ${candidateMatch}`
      )
    if (getAffectedRows(updated) === 0) return []

    const claimedRows = await this.db
      .select()
      .from(this.table)
      .where(
        sql`${this.columns.finalizerClaimToken} = ${claimToken} AND ${this.columns.finalizerClaimOwner} = ${args.claimOwner} AND ${this.columns.status} = 'business-committed' AND ${this.columns.finalizerClaimExpiresAt} > NOW()`
      )
      .limit(limit)
    const candidatesByIdentity = new Map(
      candidates.map((candidate) => [
        reservationIdentityKey(candidate.row),
        candidate,
      ])
    )
    const claimed: ClaimedPendingInvalidation[] = []
    for (const rawRow of claimedRows) {
      const row = rawRow as Record<string, unknown>
      const candidate = candidatesByIdentity.get(reservationIdentityKey(row))
      if (!candidate) continue
      claimed.push({
        scope: row.scope as string,
        key: row.key as string,
        fingerprint: row.fingerprint as string,
        token: row.token as string,
        invalidations: candidate.invalidations,
        result: candidate.result,
        claimToken,
        claimOwner: args.claimOwner,
      })
    }
    return claimed
  }

  async recover(
    completion: Omit<IdempotencyCompletion<TResult>, "result">
  ): Promise<void> {
    const scope = await boundMySqlScope(completion.scope)
    const updated = await this.db
      .update(this.table)
      .set({ status: "business-committed" })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${completion.key} AND ${this.columns.fingerprint} = ${completion.fingerprint} AND ${this.columns.token} = ${completion.token} AND ${this.columns.status} IN ('in-progress', 'business-committed')`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error("Idempotency recovery lost ownership of the reservation")
  }

  async ackInvalidations(request: {
    scope: string
    key: string
    fingerprint: string
    token: string
  }): Promise<void> {
    const scope = await boundMySqlScope(request.scope)
    const updated = await this.db
      .update(this.table)
      .set({
        pendingInvalidations: null,
        finalizerClaimOwner: null,
        finalizerClaimToken: null,
        finalizerClaimExpiresAt: null,
      })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${request.key} AND ${this.columns.fingerprint} = ${request.fingerprint} AND ${this.columns.token} = ${request.token} AND ${this.columns.status} = 'business-committed'`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error("Idempotency ack invalidations lost ownership")
  }

  async ackClaimedInvalidation(request: {
    scope: string
    key: string
    fingerprint: string
    token: string
    claimToken: string
  }): Promise<void> {
    const scope = await boundMySqlScope(request.scope)
    const updated = await this.db
      .update(this.table)
      .set({
        pendingInvalidations: null,
        finalizerClaimOwner: null,
        finalizerClaimToken: null,
        finalizerClaimExpiresAt: null,
      })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${request.key} AND ${this.columns.fingerprint} = ${request.fingerprint} AND ${this.columns.token} = ${request.token} AND ${this.columns.finalizerClaimToken} = ${request.claimToken} AND ${this.columns.status} = 'business-committed' AND ${this.columns.finalizerClaimExpiresAt} > NOW()`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error(
        "Idempotency ack claimed invalidations lost ownership or lease expired"
      )
  }

  async completeClaimedInvalidation(
    completion: IdempotencyCompletion<TResult> & { claimToken: string }
  ): Promise<void> {
    const scope = await boundMySqlScope(completion.scope)
    const updated = await this.db
      .update(this.table)
      .set({
        status: "completed",
        result: JSON.stringify(completion.result),
        pendingInvalidations: null,
        finalizerClaimOwner: null,
        finalizerClaimToken: null,
        finalizerClaimExpiresAt: null,
        completedAt: sql`NOW()`,
      })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${completion.key} AND ${this.columns.fingerprint} = ${completion.fingerprint} AND ${this.columns.token} = ${completion.token} AND ${this.columns.finalizerClaimToken} = ${completion.claimToken} AND ${this.columns.status} = 'business-committed' AND ${this.columns.finalizerClaimExpiresAt} > NOW()`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error(
        "Idempotency complete claimed invalidations lost ownership or lease expired"
      )
  }

  async complete(completion: IdempotencyCompletion<TResult>): Promise<void> {
    const scope = await boundMySqlScope(completion.scope)
    const updated = await this.db
      .update(this.table)
      .set({
        status: "completed",
        result: JSON.stringify(completion.result),
        pendingInvalidations: null,
        finalizerClaimOwner: null,
        finalizerClaimToken: null,
        finalizerClaimExpiresAt: null,
        completedAt: sql`NOW()`,
      })
      .where(
        sql`${this.columns.scope} = ${scope} AND ${this.columns.key} = ${completion.key} AND ${this.columns.fingerprint} = ${completion.fingerprint} AND ${this.columns.token} = ${completion.token} AND ${this.columns.status} = 'business-committed'`
      )
    if (getAffectedRows(updated) !== 1)
      throw new Error(
        "Idempotency completion lost ownership of the reservation"
      )
  }
}

function serializeInvalidations(
  invalidations: readonly string[] | undefined
): string | null {
  if (!invalidations || invalidations.length === 0) return null
  return JSON.stringify([...new Set(invalidations)])
}

function parseInvalidations(raw: unknown): string[] {
  if (raw === null || raw === undefined) return []
  if (typeof raw !== "string") {
    throw new Error(
      `Corrupted idempotency invalidation data: expected string, got ${typeof raw}`
    )
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      throw new Error("Corrupted idempotency invalidation data: expected array")
    }
    if (!parsed.every((entry): entry is string => typeof entry === "string")) {
      throw new Error(
        "Corrupted idempotency invalidation data: expected string entries"
      )
    }
    return [...new Set(parsed)]
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Corrupted idempotency invalidation data: malformed JSON`)
    }
    throw error
  }
}

function encodeResourceVersion(version: string | number): string {
  return typeof version === "number"
    ? JSON.stringify({ type: "number", value: version })
    : JSON.stringify({ type: "string", value: version })
}

function decodeResourceVersion(
  raw: string | undefined | null
): string | number | undefined {
  if (raw === undefined || raw === null) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      "value" in parsed
    ) {
      const record = parsed as { type?: unknown; value?: unknown }
      if (record.type === "number" && typeof record.value === "number")
        return record.value
      if (record.type === "string" && typeof record.value === "string")
        return record.value
    }
  } catch {
    // Not the typed envelope — fall through to legacy handling.
  }
  if (/^-?\d+$/.test(raw)) return Number(raw)
  return raw
}

function resolveExisting<TResult>(
  request: IdempotencyRequest,
  row: Record<string, unknown>,
  _leaseDurationMs: number
): IdempotencyAcquireResult<TResult> | undefined {
  if (row.fingerprint !== request.fingerprint) return { outcome: "conflict" }
  if (row.status === "completed" && typeof row.result === "string") {
    return { outcome: "replay", result: JSON.parse(row.result) as TResult }
  }
  if (row.status === "business-committed") {
    const resourceEntity = row.resourceEntity as string | undefined
    const resourceId = row.resourceId as string | undefined
    const resourceVersion = decodeResourceVersion(
      row.resourceVersion as string | undefined
    )
    return {
      outcome: "business-committed" as const,
      token: row.token as string,
      ...(resourceEntity && resourceId
        ? {
            resource: {
              entity: resourceEntity,
              id: resourceId,
              ...(resourceVersion !== undefined
                ? { version: resourceVersion }
                : {}),
            },
          }
        : {}),
      invalidations: parseInvalidations(row.pendingInvalidations),
    }
  }
  return undefined
}

function validateLeaseDuration(value: number | undefined): number {
  const duration = value ?? DEFAULT_LEASE_DURATION_MS
  if (
    !Number.isFinite(duration) ||
    duration < MIN_LEASE_DURATION_MS ||
    duration > MAX_LEASE_DURATION_MS
  ) {
    throw new Error(
      "Idempotency lease duration must be finite and within the allowed bounds"
    )
  }
  return duration
}

export function createDrizzleMySqlIdempotencyStore<TResult>(
  db: DrizzleSessionLike,
  table: AnyMySqlTable
): TransactionalIdempotencyPort<TResult> &
  IdempotencyFinalizationPort<TResult> {
  return new DrizzleMySqlIdempotencyStore<TResult>(db, table)
}
