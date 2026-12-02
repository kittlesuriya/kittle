import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { PersistenceProvider } from "kittle-core/ports"
import type { FrameworkAdapterDeps } from "../../server"
import { createFrameworkReadHandler } from "../createFrameworkReadHandler"

const publicSession = {
  scope: "public" as const,
  actor: null,
  raw: null,
}

function adapterDeps() {
  const resolveAbacBundle = vi.fn(async () => null)
  const assertModuleEnabled = vi.fn()
  const deps: FrameworkAdapterDeps = {
    assertValidCsrf: vi.fn(),
    resolveSession: vi.fn(async () => publicSession),
    hasCapability: vi.fn(() => false),
    resolveAbacBundle,
    assertModuleEnabled,
    assertModuleActionEnabled: vi.fn(),
    assertModuleCapabilityEnabled: vi.fn(),
    isOwnerBypass: vi.fn(() => false),
  }
  return { deps, resolveAbacBundle, assertModuleEnabled }
}

function persistence(): PersistenceProvider {
  return {
    dialect: "test",
    capabilities: {
      interactiveTransactions: false,
      atomicBatch: false,
      returningInsert: false,
      readSessions: false,
      jsonQueries: false,
      exactDecimal: false,
      persistentConnection: false,
      maxPageSize: 100,
    },
    repository: vi.fn(),
  }
}

describe("createFrameworkReadHandler", () => {
  it("supports dynamic capability resolution and returns streaming responses", async () => {
    const { deps, resolveAbacBundle } = adapterDeps()
    const resolveCapabilityConfig = vi.fn(() => ({
      skipCapabilityCheck: true as const,
    }))
    const handler = createFrameworkReadHandler({
      adapterDeps: deps,
      scope: { scope: "public" },
      moduleKey: "analytics.ingest",
      action: "read",
      validation: { query: z.object({ report: z.string() }) },
      resolveCapabilityConfig,
      createPersistence: persistence,
      definition: {
        key: "analytics.ingest.read",
        kind: "read",
        execute: ({ input }) => input,
      },
      resolveInput: async ({ validated }) =>
        (validated.validatedQuery as { report: string }).report,
      toResponse: (result) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(String(result)))
              controller.close()
            },
          }),
          { headers: { "content-type": "text/plain" } }
        ),
    })

    const response = await handler(
      new Request("https://example.test/reports?report=daily")
    )

    expect(response.status).toBe(200)
    expect(await response.text()).toBe("daily")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("x-request-id")).toBeTruthy()
    expect(resolveCapabilityConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        validated: { validatedQuery: { report: "daily" } },
        abacBundle: null,
      })
    )
    expect(resolveAbacBundle).not.toHaveBeenCalled()
  })

  it("does not allow a static capability check to pass for an anonymous request", async () => {
    const { deps, assertModuleEnabled } = adapterDeps()
    const handler = createFrameworkReadHandler({
      adapterDeps: deps,
      scope: { scope: "public" },
      moduleKey: "analytics.reports",
      action: "read",
      customCapabilityKey: "view",
      createPersistence: persistence,
      definition: {
        key: "analytics.reports.read",
        kind: "read",
        execute: async () => ({ ok: true }),
      },
      resolveInput: async () => ({}),
    })

    const response = await handler(
      new Request("https://example.test/reports")
    )

    expect(response.status).toBe(403)
    expect(assertModuleEnabled).not.toHaveBeenCalled()
  })
})
