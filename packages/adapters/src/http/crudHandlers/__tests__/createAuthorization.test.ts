/* eslint-disable @typescript-eslint/no-unnecessary-type-assertion */
import { describe, expect, it, vi } from "vitest"
import type {
  EntityDescriptor,
  InteractiveTransactionProvider,
  PersistenceProvider,
} from "kittle-core/ports"
import { bindAbacSecurityDigest, ForbiddenError } from "kittle-core/domain"
import { z } from "zod"
import { assertProtectedCreateFields } from "../shared"
import type { FrameworkAdapterDeps, FrameworkSession } from "../../../server"
import { createFrameworkWriteHandler } from "../../createFrameworkWriteHandler"

type TestRow = {
  id: string
  tenantId: string
  version: number
  immutableCode: string
  name: string
}

const entity: EntityDescriptor<TestRow> = {
  name: "create-authorization-test",
  primaryKey: "id",
  tenantField: "tenantId",
  versionField: "version",
  immutableFields: ["immutableCode"],
  fields: {
    id: { type: "string" },
    tenantId: { type: "string" },
    version: { type: "number" },
    immutableCode: { type: "string" },
    name: { type: "string" },
  },
}

function session(): FrameworkSession {
  return {
    scope: "tenant",
    actor: { id: "actor-1", type: "tenant", tenantId: "tenant-1" },
    tenant: { id: "tenant-1", enabledModuleKeys: [], enabledModuleActions: {} },
    raw: {} as never,
  }
}

describe("CRUD create authorization", () => {
  it("allows an explicitly opted-in, rate-limited public create write", async () => {
    const persistence: InteractiveTransactionProvider = {
      dialect: "test",
      capabilities: {
        interactiveTransactions: true,
        atomicBatch: false,
        returningInsert: false,
        readSessions: false,
        jsonQueries: false,
        exactDecimal: false,
        persistentConnection: false,
        maxPageSize: 100,
      },
      repository: vi.fn(),
      runInTransaction: async <TResult>(
        work: (scoped: PersistenceProvider) => Promise<TResult>
      ): Promise<TResult> => work(persistence),
    }
    const resolveAbacBundle = vi.fn(async () => null)
    const hasCapability = vi.fn()
    const deps: FrameworkAdapterDeps = {
      assertValidCsrf: vi.fn(),
      resolveSession: vi.fn(async (): Promise<FrameworkSession> => ({
        scope: "public" as const,
        actor: null,
        raw: null,
      })),
      hasCapability,
      resolveAbacBundle,
      assertModuleEnabled: vi.fn(),
      assertModuleActionEnabled: vi.fn(),
      assertModuleCapabilityEnabled: vi.fn(),
      isOwnerBypass: vi.fn(() => false),
    }
    const handler = createFrameworkWriteHandler({
      adapterDeps: deps,
      scope: { scope: "public" },
      moduleKey: "test.public-ingest",
      action: "create",
      allowPublicWrites: true,
      skipCapabilityCheck: true,
      rateLimit: {
        config: { max: 10, timeWindow: "1 minute" },
        consistency: "atomic",
      },
      getRateLimitStore: async () => ({
        increment: vi.fn(async () => ({ count: 1, resetAt: Date.now() + 60_000 })),
        incrementAtomically: vi.fn(async () => ({
          count: 1,
          resetAt: Date.now() + 60_000,
        })),
      }),
      runtimeCapabilities: {
        deferredExecution: false,
        objectStorage: false,
        cache: false,
      },
      createPersistence: () => persistence,
      definition: {
        key: "test.public-ingest",
        kind: "mutation",
        atomicity: { kind: "standard", mode: "required" },
        authorization: { authorize: async () => ({ allowed: true }) },
        execute: async () => ({ accepted: true }),
      },
      resolveInput: async () => ({}),
    })

    const response = await handler(
      new Request("https://example.test/ingest", { method: "POST" })
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ accepted: true })
    expect(resolveAbacBundle).not.toHaveBeenCalled()
    expect(hasCapability).not.toHaveBeenCalled()
  })

  it.each(["id", "tenantId", "version", "immutableCode"])(
    "rejects client-supplied %s",
    (field) => {
      expect(() =>
        assertProtectedCreateFields(entity, { [field]: "client" })
      ).toThrow(ForbiddenError)
    }
  )

  it("rejects computed display fields from client create data", () => {
    const computedEntity = {
      ...entity,
      fields: {
        ...entity.fields,
        displayName: { type: "string" as const, computed: true },
      },
    } as EntityDescriptor<TestRow>

    expect(() =>
      assertProtectedCreateFields(computedEntity, {
        displayName: "client value",
      })
    ).toThrow(ForbiddenError)
  })

  it("fails closed when a capability-enabled write has no ABAC bundle", async () => {
    const execute = vi.fn()
    const deps: FrameworkAdapterDeps = {
      assertValidCsrf: vi.fn(),
      resolveSession: vi.fn(async () => session()),
      hasCapability: vi.fn(() => true),
      resolveAbacBundle: vi.fn(async () => null),
      assertModuleEnabled: vi.fn(),
      assertModuleActionEnabled: vi.fn(),
      assertModuleCapabilityEnabled: vi.fn(),
      isOwnerBypass: vi.fn(() => false),
    }
    const handler = createFrameworkWriteHandler({
      adapterDeps: deps,
      scope: { scope: "tenant" },
      moduleKey: "test.create-authorization",
      action: "create",
      customCapabilityKey: "manage",
      createPersistence: vi.fn(() => ({}) as PersistenceProvider),
      definition: { key: "test.create", execute } as never,
      resolveInput: vi.fn(async () => ({})),
    })

    const response = await handler(
      new Request("https://example.test/items", { method: "POST" })
    )

    expect(response.status).toBe(403)
    expect(execute).not.toHaveBeenCalled()
  })

  it("fails closed when a skip-capability write has no ABAC bundle", async () => {
    const execute = vi.fn()
    const deps: FrameworkAdapterDeps = {
      assertValidCsrf: vi.fn(),
      resolveSession: vi.fn(async () => session()),
      hasCapability: vi.fn(),
      resolveAbacBundle: vi.fn(async () => null),
      assertModuleEnabled: vi.fn(),
      assertModuleActionEnabled: vi.fn(),
      assertModuleCapabilityEnabled: vi.fn(),
      isOwnerBypass: vi.fn(() => false),
    }
    const handler = createFrameworkWriteHandler({
      adapterDeps: deps,
      scope: { scope: "tenant" },
      moduleKey: "test.create-authorization",
      action: "create",
      skipCapabilityCheck: true,
      createPersistence: vi.fn(() => ({}) as PersistenceProvider),
      definition: { key: "test.create", execute } as never,
      resolveInput: vi.fn(async () => ({})),
    })

    const response = await handler(
      new Request("https://example.test/items", { method: "POST" })
    )

    expect(response.status).toBe(403)
    expect(execute).not.toHaveBeenCalled()
  })

  it("does not let an impersonated owner bypass ABAC", async () => {
    const execute = vi.fn()
    const resolveAbacBundle = vi.fn(async () => null)
    const impersonated = session()
    if (impersonated.actor)
      impersonated.actor.impersonatedById = "platform-admin-1"
    const deps: FrameworkAdapterDeps = {
      assertValidCsrf: vi.fn(),
      resolveSession: vi.fn(async () => impersonated),
      hasCapability: vi.fn(() => true),
      resolveAbacBundle,
      assertModuleEnabled: vi.fn(),
      assertModuleActionEnabled: vi.fn(),
      assertModuleCapabilityEnabled: vi.fn(),
      isOwnerBypass: vi.fn(() => true),
    }
    const handler = createFrameworkWriteHandler({
      adapterDeps: deps,
      scope: { scope: "tenant" },
      moduleKey: "test.create-authorization",
      action: "create",
      skipCapabilityCheck: true,
      createPersistence: vi.fn(() => ({}) as PersistenceProvider),
      definition: { key: "test.create", execute } as never,
      resolveInput: vi.fn(async () => ({})),
    })

    const response = await handler(
      new Request("https://example.test/items", { method: "POST" })
    )

    expect(response.status).toBe(403)
    expect(execute).not.toHaveBeenCalled()
    expect(resolveAbacBundle).toHaveBeenCalledTimes(1)
  })

  it("resolves per-payload capability from validated input and the request bundle", async () => {
    const abacBundle = await bindAbacSecurityDigest({
      mode: "tenant",
      moduleKey: "test.create-authorization",
      policies: [],
      context: {},
      defaultEffect: "deny",
      fieldCatalog: {},
    })
    const resolveCapabilityConfig = vi.fn(
      ({ validated }: { validated: { validatedBody?: unknown } }) => {
        expect(validated.validatedBody).toEqual({ action: "publish" })
        return { customCapabilityKey: "publish" }
      }
    )
    const hasCapability = vi.fn(() => false)
    const deps: FrameworkAdapterDeps = {
      assertValidCsrf: vi.fn(),
      resolveSession: vi.fn(async () => session()),
      hasCapability,
      resolveAbacBundle: vi.fn(async () => abacBundle),
      assertModuleEnabled: vi.fn(),
      assertModuleActionEnabled: vi.fn(),
      assertModuleCapabilityEnabled: vi.fn(),
      isOwnerBypass: vi.fn(() => false),
    }
    const execute = vi.fn()
    const handler = createFrameworkWriteHandler({
      adapterDeps: deps,
      scope: { scope: "tenant" },
      moduleKey: "test.create-authorization",
      action: "create",
      resolveCapabilityConfig,
      validation: { body: z.object({ action: z.string() }) },
      createPersistence: vi.fn(() => ({}) as PersistenceProvider),
      definition: { key: "test.create", execute } as never,
      resolveInput: vi.fn(async () => ({})),
    })

    const response = await handler(
      new Request("https://example.test/items", {
        method: "POST",
        body: JSON.stringify({ action: "publish" }),
        headers: { "content-type": "application/json" },
      })
    )

    expect(response.status).toBe(403)
    expect(resolveCapabilityConfig).toHaveBeenCalledWith(
      expect.objectContaining({ abacBundle })
    )
    expect(hasCapability).toHaveBeenCalledWith(
      expect.objectContaining({ capabilityKey: "publish" })
    )
    expect(execute).not.toHaveBeenCalled()
  })
})
