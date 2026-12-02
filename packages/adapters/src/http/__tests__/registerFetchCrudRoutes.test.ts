import { describe, expect, it, vi } from "vitest"
import { registerFetchCrudRoutes } from "../registerFetchCrudRoutes"
import type {
  FetchRouteHandler,
  FetchRouteRegistrar,
} from "../registerFetchCrudRoutes"

describe("registerFetchCrudRoutes", () => {
  it("registers context-compatible handlers with prefixed paths", async () => {
    const register = vi.fn<FetchRouteRegistrar["register"]>()
    const handler: FetchRouteHandler = vi.fn(async () => new Response("ok"))
    const registrar = { register }
    const request = new Request("https://example.test/items/1")
    const context = { params: Promise.resolve({ id: "1" }) }

    registerFetchCrudRoutes({
      registrar,
      handlers: { detail: handler },
      routes: { detail: { method: "GET", path: "/items/:id" } },
      prefix: "/api",
    })

    expect(register).toHaveBeenCalledWith("GET", "/api/items/:id", handler)
    const registeredHandler = register.mock.calls[0]![2]
    await registeredHandler(request, context)
    expect(handler).toHaveBeenCalledWith(request, context)
  })

  it("fails when a configured route has no matching handler", () => {
    expect(() =>
      registerFetchCrudRoutes({
        registrar: { register: vi.fn() },
        handlers: {},
        routes: { create: { method: "POST", path: "/items" } },
      })
    ).toThrow(/configured without a matching CRUD handler/)
  })
})
