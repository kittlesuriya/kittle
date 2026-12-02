import { ConfigurationError } from "kittle-core/domain"

export type FetchHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
export type FetchCrudRouteKey =
  | "list"
  | "detail"
  | "create"
  | "update"
  | "delete"

export type FetchRouteHandler = (
  request: Request,
  context?: { params?: Promise<unknown> }
) => Promise<Response>

export interface FetchRouteRegistrar {
  register(method: FetchHttpMethod, path: string, handler: FetchRouteHandler): void
}

export interface FetchCrudRouteConfig {
  method: FetchHttpMethod
  path: string
}

export type FetchCrudRouteMap = Partial<
  Record<FetchCrudRouteKey, FetchCrudRouteConfig>
>

export type FetchCrudHandlers = Partial<
  Record<FetchCrudRouteKey, FetchRouteHandler>
>

export function registerFetchCrudRoutes(args: {
  registrar: FetchRouteRegistrar
  handlers: FetchCrudHandlers
  routes: FetchCrudRouteMap
  prefix?: string
}): void {
  const prefix = args.prefix ?? ""
  for (const [key, route] of Object.entries(args.routes)) {
    if (!route) continue
    const handler = args.handlers[key as FetchCrudRouteKey]
    if (!handler) {
      throw new ConfigurationError(
        `Fetch route "${key}" is configured without a matching CRUD handler.`
      )
    }
    args.registrar.register(route.method, `${prefix}${route.path}`, handler)
  }
}
