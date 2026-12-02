import { createOperationContext, runOperation } from "kittle-core/operation"
import type { OperationDefinition } from "kittle-core/operation"
import {
  CapabilityError,
  ConfigurationError,
  ForbiddenError,
  UnauthorizedError,
  assertAbacSecurityDigest,
  createAbacAuthorizer,
} from "kittle-core/domain"
import {
  assertCapabilityConfigValid,
  resolveCapabilityKey,
} from "kittle-core/entity/capabilityCheck"
import type { CapabilityCheckConfig } from "kittle-core/entity/capabilityCheck"
import {
  createReadOnlyPersistenceProvider,
  createTenantScopedPersistenceProvider,
} from "kittle-core/ports"
import type {
  PersistenceProvider,
  RuntimeCapabilities,
} from "kittle-core/ports"
import {
  enforceRateLimit,
  type RateLimitConfig,
  type RateLimitFailureMode,
  type RateLimitStore,
} from "kittle-core/rate-limit"
import { CacheBackedRateLimitStore } from "../cache"
import type { CacheAdapter } from "kittle-core/cache"
import type {
  FrameworkAdapterDeps,
  FrameworkScope,
  FrameworkSession,
} from "../server"
import {
  boundRateLimitKeyMaterial,
} from "./idempotency"
import type {
  CrudScopeConfig,
  ResolveFrameworkCapabilityConfig,
} from "./createFrameworkWriteHandler"
import {
  enrichValidatedContext,
  type ScopedFrameworkValidatedContext,
  type ScopedFrameworkValidation,
} from "./frameworkRequest"
import { bindOperationAbacBundle } from "./operationAbacBundle"
import {
  createFrameworkErrorHandler,
  frameworkJson,
  type FrameworkErrorHandlerOptions,
} from "./handleFrameworkCoreError"
import { resolveRequestMetadata } from "./requestBody"

export type FrameworkReadOperation<TInput, TResult> = Extract<
  OperationDefinition<TInput, TResult>,
  { kind: "read" }
>

export interface FrameworkReadHandlerArgs<TInput, TResult> {
  adapterDeps: FrameworkAdapterDeps
  scope: CrudScopeConfig
  moduleKey: string
  action: "read"
  validation?: ScopedFrameworkValidation
  rateLimit?: {
    config: RateLimitConfig
    consistency?: "atomic" | "best-effort"
    failureMode?: RateLimitFailureMode
    key?: (request: Request, session: FrameworkSession) => string
  }
  getRateLimitStore?: () => Promise<RateLimitStore>
  getCacheAdapter?: () => Promise<CacheAdapter>
  runtimeCapabilities?: RuntimeCapabilities
  createPersistence: (session: FrameworkSession) => PersistenceProvider
  definition: FrameworkReadOperation<TInput, TResult>
  resolveCapabilityConfig?: ResolveFrameworkCapabilityConfig
  resolveInput: (args: {
    request: Request
    validated: ScopedFrameworkValidatedContext
    session: FrameworkSession
    abacBundle: import("../server").AbacBundle | null
  }) => Promise<TInput>
  toResponse?: (result: TResult) => Response
  reportError?: FrameworkErrorHandlerOptions["reportError"]
  mapDriverError?: FrameworkErrorHandlerOptions["mapDriverError"]
  errorExposure?: FrameworkErrorHandlerOptions["errorExposure"]
}

function isOwnerBypass(
  adapterDeps: FrameworkAdapterDeps,
  scope: FrameworkScope,
  session: FrameworkSession
): boolean {
  return (
    session.actor?.bypassAuthority === true &&
    !session.actor.impersonatedById &&
    adapterDeps.isOwnerBypass({ scope, session })
  )
}

function responseWithMetadata(
  response: Response,
  metadata: ReturnType<typeof resolveRequestMetadata>
): Response {
  const headers = new Headers(response.headers)
  headers.set("x-request-id", metadata.requestId)
  if (metadata.correlationId)
    headers.set("x-correlation-id", metadata.correlationId)
  headers.set("cache-control", "no-store")
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export function createFrameworkReadHandler<TInput, TResult>(
  args: FrameworkReadHandlerArgs<TInput, TResult> &
    Partial<CapabilityCheckConfig>
) {
  const errorHandler = createFrameworkErrorHandler({
    ...(args.errorExposure ? { errorExposure: args.errorExposure } : {}),
    ...(args.reportError ? { reportError: args.reportError } : {}),
    ...(args.mapDriverError ? { mapDriverError: args.mapDriverError } : {}),
  })
  const staticCapabilityConfig = args.resolveCapabilityConfig
    ? undefined
    : {
        ...(args.skipCapabilityCheck !== undefined
          ? { skipCapabilityCheck: args.skipCapabilityCheck }
          : {}),
        ...(args.customCapabilityKey !== undefined
          ? { customCapabilityKey: args.customCapabilityKey }
          : {}),
      }

  if (staticCapabilityConfig) {
    assertCapabilityConfigValid(staticCapabilityConfig)
  } else if (!args.resolveCapabilityConfig) {
    throw new ConfigurationError(
      `Read handler for "${args.moduleKey}" must declare a capability config or resolveCapabilityConfig`
    )
  }

  return async (request: Request, context?: { params?: Promise<unknown> }) => {
    let metadata = resolveRequestMetadata(request)
    try {
      metadata = resolveRequestMetadata(
        request,
        args.adapterDeps.resolveClientIp,
        args.adapterDeps.resolveHttpMetadata?.(request)
      )
      if (args.scope.csrfRequired === true) {
        args.adapterDeps.assertValidCsrf(request)
      }
      const sessionRequired =
        args.scope.sessionRequired ?? args.scope.scope !== "public"
      const session = await args.adapterDeps.resolveSession({
        scope: args.scope.scope,
        request,
        requireSession: sessionRequired,
      })
      if (!session.actor && args.scope.scope !== "public") {
        throw new UnauthorizedError()
      }

      const bypass =
        session.actor !== null &&
        isOwnerBypass(args.adapterDeps, args.scope.scope, session)
      const staticCapabilityMode = staticCapabilityConfig
        ? resolveCapabilityKey(staticCapabilityConfig)
        : undefined
      if (staticCapabilityMode?.enabled && !session.actor) {
        throw new CapabilityError(
          `${args.moduleKey}:${staticCapabilityMode.key}`
        )
      }
      let abacBundle = null
      if (session.actor && !bypass) {
        if (
          staticCapabilityMode?.enabled &&
          !args.adapterDeps.hasCapability({
            scope: args.scope.scope,
            moduleKey: args.moduleKey,
            capabilityKey: staticCapabilityMode.key!,
            session,
          })
        ) {
          throw new CapabilityError(
            `${args.moduleKey}:${staticCapabilityMode.key}`
          )
        }

        abacBundle = await args.adapterDeps.resolveAbacBundle({
          scope: args.scope.scope,
          moduleKey: args.moduleKey,
          session,
        })
        if (!abacBundle) {
          throw new ForbiddenError("ABAC authorization bundle unavailable")
        }
        await assertAbacSecurityDigest(abacBundle)
        if (staticCapabilityMode?.enabled) {
          createAbacAuthorizer(abacBundle).assertGlobalCapability(
            staticCapabilityMode.key!
          )
        }
      }

      args.adapterDeps.assertModuleEnabled({
        scope: args.scope.scope,
        moduleKey: args.moduleKey,
        session,
      })
      args.adapterDeps.assertModuleActionEnabled({
        scope: args.scope.scope,
        moduleKey: args.moduleKey,
        action: args.action,
        session,
      })

      const validated = await enrichValidatedContext({
        request,
        ...(context ? { context } : {}),
        ...(args.validation ? { validation: args.validation } : {}),
      })
      if (args.resolveCapabilityConfig) {
        const config = await args.resolveCapabilityConfig({
          request,
          validated,
          session,
          abacBundle,
        })
        assertCapabilityConfigValid(config)
        const capability = resolveCapabilityKey(config)
        if (capability.enabled) {
          if (
            !session.actor ||
            !args.adapterDeps.hasCapability({
              scope: args.scope.scope,
              moduleKey: args.moduleKey,
              capabilityKey: capability.key!,
              session,
            })
          ) {
            throw new CapabilityError(
              `${args.moduleKey}:${capability.key}`
            )
          }
          args.adapterDeps.assertModuleCapabilityEnabled({
            scope: args.scope.scope,
            moduleKey: args.moduleKey,
            capabilityKey: capability.key!,
            session,
          })
          if (abacBundle) {
            createAbacAuthorizer(abacBundle).assertGlobalCapability(
              capability.key!
            )
          }
        }
      } else {
        const capability = staticCapabilityMode!
        if (capability.enabled) {
          args.adapterDeps.assertModuleCapabilityEnabled({
            scope: args.scope.scope,
            moduleKey: args.moduleKey,
            capabilityKey: capability.key!,
            session,
          })
        }
      }

      if (args.rateLimit) {
        const consistency =
          args.rateLimit.consistency ??
          args.rateLimit.config.consistency ??
          "atomic"
        let store: RateLimitStore
        if (consistency === "atomic") {
          const getRateLimitStore =
            args.getRateLimitStore ?? args.adapterDeps.getRateLimitStore
          if (!getRateLimitStore) {
            throw new ConfigurationError(
              `Atomic rate limit for "${args.moduleKey}" requires an atomic rate-limit store`
            )
          }
          store = await getRateLimitStore()
        } else {
          if (!args.getCacheAdapter) {
            throw new ConfigurationError(
              `Best-effort rate limit for "${args.moduleKey}" requires a cache adapter`
            )
          }
          store = new CacheBackedRateLimitStore(await args.getCacheAdapter())
        }
        const customKey = args.rateLimit.key?.(request, session)
        const customMaterial =
          customKey !== undefined
            ? await boundRateLimitKeyMaterial(customKey)
            : undefined
        const rateKey = session.actor
          ? `${args.scope.scope}:${session.actor.tenantId ?? "platform"}:${args.moduleKey}:${args.action}:${customMaterial ?? `${session.actor.id}:${metadata.ipAddress}`}`
          : `public:${args.moduleKey}:${args.action}:${customMaterial ?? metadata.ipAddress}`
        await enforceRateLimit({
          store,
          key: rateKey,
          config: args.rateLimit.config,
          consistency,
          ...(args.rateLimit.failureMode !== undefined
            ? { failureMode: args.rateLimit.failureMode }
            : {}),
        })
      }

      const input = await args.resolveInput({
        request,
        validated,
        session,
        abacBundle,
      })
      const basePersistence = args.createPersistence(session)
      const tenantPersistence =
        session.scope === "tenant"
          ? createTenantScopedPersistenceProvider(
              basePersistence,
              session.actor.tenantId
            )
          : basePersistence
      const persistence = createReadOnlyPersistenceProvider(tenantPersistence)
      const operationRequest = {
        requestId: metadata.requestId,
        correlationId: metadata.correlationId,
        tenantId: session.actor?.tenantId ?? null,
        ...(session.actor
          ? {
              actor: {
                id: session.actor.id,
                type: session.actor.type,
                impersonatedById: session.actor.impersonatedById ?? null,
              },
            }
          : {}),
        metadata: {
          requestId: metadata.requestId,
          ipAddress: metadata.ipAddress,
          userAgent: metadata.userAgent,
          scope: args.scope.scope,
          frameworkSession: session,
        },
      }
      bindOperationAbacBundle(operationRequest, abacBundle)
      const operation = createOperationContext({
        persistence: persistence as PersistenceProvider,
        runtimeCapabilities: args.runtimeCapabilities ?? {
          deferredExecution: false,
          objectStorage: false,
          cache: false,
        },
        request: operationRequest,
      })
      const result = await runOperation({
        operation,
        definition: args.definition,
        input,
      })
      const response = args.toResponse
        ? args.toResponse(result)
        : frameworkJson(result)
      return responseWithMetadata(response, metadata)
    } catch (error) {
      return errorHandler(error, {
        requestId: metadata.requestId,
        correlationId: metadata.correlationId,
      })
    }
  }
}
