import type { CacheAdapter } from "kittle-core/cache"

const TAG_PREFIX = "__tag__"
const DEFAULT_MAX_ENTRIES = 10_000
const DEFAULT_MAX_TAG_MEMBERSHIPS = 100_000
const DEFAULT_MAX_RATE_LIMIT_BUCKETS = 50_000
const DEFAULT_MAX_TAG_GENERATIONS = 50_000
const PRUNE_EVERY_MUTATIONS = 128
const PRUNE_BATCH_SIZE = 256
const VERIFIED_ABAC_BUNDLE = Symbol.for("kittle.verified-abac-bundle")
const IMMUTABLE_VERIFIED_BUNDLES = new WeakSet<object>()

type CacheValueRecord = {
  value: unknown
  expiresAt?: number
  revision: number
}

export interface InMemoryCacheAdapterOptions {
  /** Maximum number of cached values. Least-recently-used values are evicted. */
  maxEntries?: number
  /** Maximum number of tag-to-key memberships. New memberships fail when full. */
  maxTagMemberships?: number
  /** Maximum active atomic rate-limit buckets. New keys fail when full. */
  maxRateLimitBuckets?: number
  /** Maximum distinct tag generations. New tags fail when full. */
  maxTagGenerations?: number
}

export class InMemoryCacheAdapter implements CacheAdapter {
  // Synchronous map mutations are atomic within this adapter's event loop, so
  // tag generations are linearizable, but only within a single JS process.
  // It satisfies cacheMode: "inMemory". Correctness-critical callers that can
  // run in more than one process must instead compose it with a shared
  // generation store (SharedGenerationCacheAdapter) and use cacheMode:
  // "shared".
  // Tag generations are bounded but never evicted: doing so could reuse an
  // old generation and make stale cache entries visible again.
  readonly capabilities = {
    tagGenerationConsistency: "linearizable" as const,
    coherenceScope: "process" as const,
  }
  private values = new Map<string, CacheValueRecord>()
  private revisions = new Map<string, number>()
  private tags = new Map<string, Map<string, number>>()
  private tagsByKey = new Map<string, Set<string>>()
  private tagMembershipCount = 0
  private generations = new Map<string, string>()
  private rateLimitBuckets = new Map<
    string,
    { count: number; resetAt: number }
  >()
  private mutationsSincePrune = 0
  private valueSweepIterator:
    | Iterator<[string, CacheValueRecord]>
    | undefined
  private rateLimitSweepIterator:
    | Iterator<[string, { count: number; resetAt: number }]>
    | undefined
  private readonly maxEntries: number
  private readonly maxTagMemberships: number
  private readonly maxRateLimitBuckets: number
  private readonly maxTagGenerations: number

  constructor(options: InMemoryCacheAdapterOptions = {}) {
    const limits = {
      maxEntries: options.maxEntries ?? DEFAULT_MAX_ENTRIES,
      maxTagMemberships:
        options.maxTagMemberships ?? DEFAULT_MAX_TAG_MEMBERSHIPS,
      maxRateLimitBuckets:
        options.maxRateLimitBuckets ?? DEFAULT_MAX_RATE_LIMIT_BUCKETS,
      maxTagGenerations:
        options.maxTagGenerations ?? DEFAULT_MAX_TAG_GENERATIONS,
    }
    for (const [name, value] of Object.entries(limits)) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new RangeError(`${name} must be a positive safe integer`)
      }
    }
    this.maxEntries = limits.maxEntries
    this.maxTagMemberships = limits.maxTagMemberships
    this.maxRateLimitBuckets = limits.maxRateLimitBuckets
    this.maxTagGenerations = limits.maxTagGenerations
  }

  /**
   * Sweep a bounded number of records so a mutation never triggers a full-map
   * scan. Key-to-tag indexes let removals clean memberships without scanning
   * every tag.
   */
  private pruneExpired(now: number = Date.now()): void {
    this.sweepExpiredValues(now)
    this.sweepExpiredRateLimitBuckets(now)
  }

  private sweepExpiredValues(now: number): void {
    let remaining = PRUNE_BATCH_SIZE
    while (remaining > 0) {
      this.valueSweepIterator ??= this.values.entries()
      const next = this.valueSweepIterator.next()
      if (next.done) {
        this.valueSweepIterator = undefined
        return
      }
      const [key, record] = next.value
      if (record.expiresAt !== undefined && record.expiresAt <= now) {
        this.removeValue(key)
      }
      remaining -= 1
    }
  }

  private sweepExpiredRateLimitBuckets(now: number): void {
    let remaining = PRUNE_BATCH_SIZE
    while (remaining > 0) {
      this.rateLimitSweepIterator ??= this.rateLimitBuckets.entries()
      const next = this.rateLimitSweepIterator.next()
      if (next.done) {
        this.rateLimitSweepIterator = undefined
        return
      }
      const [key, bucket] = next.value
      if (bucket.resetAt <= now) this.rateLimitBuckets.delete(key)
      remaining -= 1
    }
  }

  private removeTagMembership(key: string, tagKey: string): void {
    const tagKeys = this.tags.get(tagKey)
    if (tagKeys?.delete(key)) this.tagMembershipCount -= 1
    if (tagKeys?.size === 0) this.tags.delete(tagKey)

    const keyTags = this.tagsByKey.get(key)
    keyTags?.delete(tagKey)
    if (keyTags?.size === 0) this.tagsByKey.delete(key)
  }

  private removeValue(key: string): void {
    this.values.delete(key)
    this.revisions.delete(key)
    for (const tagKey of this.tagsByKey.get(key) ?? []) {
      const tagKeys = this.tags.get(tagKey)
      if (tagKeys?.delete(key)) this.tagMembershipCount -= 1
      if (tagKeys?.size === 0) this.tags.delete(tagKey)
    }
    this.tagsByKey.delete(key)
  }

  private evictLeastRecentlyUsed(): void {
    while (this.values.size > this.maxEntries) {
      const oldestKey = this.values.keys().next().value
      if (oldestKey === undefined) return
      this.removeValue(oldestKey)
    }
  }

  private markRecentlyUsed(
    key: string,
    record: CacheValueRecord
  ): void {
    this.values.delete(key)
    this.values.set(key, record)
  }

  private noteMutation(): void {
    this.mutationsSincePrune += 1
    if (this.mutationsSincePrune >= PRUNE_EVERY_MUTATIONS) {
      this.mutationsSincePrune = 0
      this.pruneExpired()
    }
  }

  private isExpired(record: { expiresAt?: number } | undefined): boolean {
    return record?.expiresAt !== undefined && record.expiresAt <= Date.now()
  }

  private clone<T>(value: T): T {
    if (isDeeplyFrozenVerifiedAbacBundle(value)) return value
    return structuredClone(value)
  }

  private pruneIfExpired(key: string): void {
    const record = this.values.get(key)
    if (this.isExpired(record)) this.removeValue(key)
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async get<T>(key: string): Promise<T | undefined> {
    this.pruneIfExpired(key)
    const record = this.values.get(key)
    if (!record) return undefined
    this.markRecentlyUsed(key, record)
    return this.clone(record.value as T)
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async set<T>(key: string, data: T, ttlMs?: number): Promise<void> {
    const value = this.clone(data)
    const revision = (this.revisions.get(key) ?? 0) + 1
    this.revisions.set(key, revision)
    this.values.set(
      key,
      ttlMs
        ? { value, expiresAt: Date.now() + ttlMs, revision }
        : { value, revision }
    )
    this.evictLeastRecentlyUsed()
    this.noteMutation()
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async delete(key: string): Promise<boolean> {
    const existed = this.values.has(key)
    this.removeValue(key)
    this.noteMutation()
    return existed
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async has(key: string): Promise<boolean> {
    this.pruneIfExpired(key)
    const record = this.values.get(key)
    if (!record) return false
    this.markRecentlyUsed(key, record)
    return true
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async clear(): Promise<void> {
    this.values.clear()
    this.revisions.clear()
    this.tags.clear()
    this.tagsByKey.clear()
    this.tagMembershipCount = 0
    this.generations.clear()
    this.rateLimitBuckets.clear()
    this.mutationsSincePrune = 0
    this.valueSweepIterator = undefined
    this.rateLimitSweepIterator = undefined
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async addToTag(tag: string, key: string): Promise<void> {
    const tagKey = `${TAG_PREFIX}:${tag}`
    const keys = this.tags.get(tagKey) ?? new Map<string, number>()
    if (
      !keys.has(key) &&
      this.tagMembershipCount >= this.maxTagMemberships
    ) {
      throw new RangeError(
        `InMemoryCacheAdapter tag membership limit (${this.maxTagMemberships}) reached`
      )
    }
    if (!keys.has(key)) this.tagMembershipCount += 1
    keys.set(key, this.revisions.get(key) ?? 0)
    this.tags.set(tagKey, keys)
    const keyTags = this.tagsByKey.get(key) ?? new Set<string>()
    keyTags.add(tagKey)
    this.tagsByKey.set(key, keyTags)
    this.noteMutation()
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async getTagKeys(tag: string): Promise<string[]> {
    const tagKey = `${TAG_PREFIX}:${tag}`
    return Array.from(this.tags.get(tagKey)?.keys() ?? [])
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async deleteTag(tag: string): Promise<void> {
    const tagKey = `${TAG_PREFIX}:${tag}`
    const keys = this.tags.get(tagKey)
    if (keys) {
      for (const [key, taggedRevision] of keys) {
        if (taggedRevision === this.values.get(key)?.revision) {
          this.removeValue(key)
        } else {
          this.removeTagMembership(key, tagKey)
        }
      }
    }
    this.tags.delete(tagKey)
    this.noteMutation()
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async getTagGeneration(tag: string): Promise<string> {
    return this.generations.get(tag) ?? "0"
  }

  // A single map update is atomic within this adapter's event loop.
  // eslint-disable-next-line @typescript-eslint/require-await
  async advanceTagGeneration(tag: string): Promise<string> {
    const current = this.generations.get(tag)
    if (current === undefined && this.generations.size >= this.maxTagGenerations) {
      throw new RangeError(
        `InMemoryCacheAdapter tag generation limit (${this.maxTagGenerations}) reached`
      )
    }
    const next = String(Number(current ?? "0") + 1)
    this.generations.set(tag, next)
    return next
  }

  // Synchronous map mutation is atomic for this single-process adapter.
  // eslint-disable-next-line @typescript-eslint/require-await
  async incrementRateLimitAtomically(
    key: string,
    windowMs: number
  ): Promise<{ count: number; resetAt: number }> {
    const now = Date.now()
    const current = this.rateLimitBuckets.get(key)
    if (!current && this.rateLimitBuckets.size >= this.maxRateLimitBuckets) {
      this.sweepExpiredRateLimitBuckets(now)
      if (this.rateLimitBuckets.size >= this.maxRateLimitBuckets) {
        throw new RangeError(
          `InMemoryCacheAdapter atomic rate-limit bucket limit (${this.maxRateLimitBuckets}) reached`
        )
      }
    }

    const bucket =
      current && current.resetAt > now
        ? current
        : { count: 0, resetAt: now + windowMs }
    bucket.count += 1
    this.rateLimitBuckets.set(key, bucket)
    this.noteMutation()
    return { ...bucket }
  }
}

function isDeeplyFrozenVerifiedAbacBundle(value: unknown): boolean {
  if (!value || typeof value !== "object") return false
  if (IMMUTABLE_VERIFIED_BUNDLES.has(value)) return true
  const brand = Object.getOwnPropertyDescriptor(value, VERIFIED_ABAC_BUNDLE)
  if (brand?.value !== true || !isDeeplyFrozen(value, new WeakSet())) {
    return false
  }
  IMMUTABLE_VERIFIED_BUNDLES.add(value)
  return true
}

function isDeeplyFrozen(value: object, visited: WeakSet<object>): boolean {
  if (visited.has(value)) return true
  if (!Object.isFrozen(value)) return false
  visited.add(value)
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !("value" in descriptor)) return false
    const child: unknown = descriptor.value
    if (
      child !== null &&
      (typeof child === "object" || typeof child === "function") &&
      !isDeeplyFrozen(child, visited)
    ) {
      return false
    }
  }
  return true
}
