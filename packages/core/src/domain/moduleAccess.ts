import { resolveCapabilityKey } from "../entity/capabilityCheck"
import {
  ENTITY_DEFINITION_BRAND,
  type BrandedEntityDefinition,
  type EntityRouteConfig,
} from "../entity/defineEntity"
import { cloneAndFreezeDefinition } from "../foundation/definitionIntegrity"
import { ConfigurationError } from "../foundation/errors"
import {
  assertAbacCatalog,
  defineAbacModule,
  type AbacFieldDefinition,
  type BrandedAbacModuleCatalog,
} from "./abacCatalog"

/** A named data dependency on another registered module. */
export interface ModuleAccessDependency {
  readonly key: string
  readonly sourceModule: string
  /** When given, the source module must declare this ABAC action. */
  readonly action?: string
}

export interface ModuleAccessInput {
  readonly moduleKey: string
  readonly entity?: Pick<
    BrandedEntityDefinition<unknown>,
    "moduleKey" | "routes" | "policy" | typeof ENTITY_DEFINITION_BRAND
  >
  /** Additional ABAC actions evaluated against a record or collection scope. */
  readonly actions?: readonly string[]
  /** Additional grantable capabilities for module-level gates. */
  readonly capabilities?: readonly string[]
  readonly fields?: Readonly<Record<string, AbacFieldDefinition>>
  /** Data references that do not declare any action or capability grants. */
  readonly dependencies?: readonly ModuleAccessDependency[]
}

export interface FrontendAccessModule {
  readonly moduleKey: string
  readonly actions: readonly string[]
  readonly capabilities: readonly string[]
  readonly fields: Readonly<
    Record<
      string,
      Readonly<Omit<AbacFieldDefinition, "operators">> & {
        readonly operators: readonly AbacFieldDefinition["operators"][number][]
      }
    >
  >
  readonly routes?: Readonly<EntityRouteConfig>
  readonly dependencies: readonly ModuleAccessDependency[]
}

const MODULE_ACCESS_BRAND: unique symbol = Symbol("kittle.moduleAccess")

export interface ModuleAccessDefinition {
  readonly [MODULE_ACCESS_BRAND]: true
  readonly abacCatalog: BrandedAbacModuleCatalog
  readonly routes?: Readonly<EntityRouteConfig>
  readonly dependencies: readonly ModuleAccessDependency[]
}

export interface AccessRegistry {
  readonly frontendCatalog: readonly FrontendAccessModule[]
  readonly abacCatalogs: Readonly<Record<string, BrandedAbacModuleCatalog>>
}

/**
 * Defines one module's access surface. Export this value from the module and
 * include it in the host's explicit registry.
 */
export function defineModuleAccess(
  input: ModuleAccessInput
): ModuleAccessDefinition {
  const {
    moduleKey,
    entity,
    actions: additionalActions = [],
    capabilities: additionalCapabilities = [],
    fields = {},
    dependencies: declaredDependencies = [],
  } = input
  if (
    entity !== undefined &&
    (!entity ||
      !Object.hasOwn(entity, ENTITY_DEFINITION_BRAND) ||
      entity[ENTITY_DEFINITION_BRAND] !== true ||
      entity.moduleKey !== moduleKey)
  ) {
    throw new ConfigurationError(
      `Module "${moduleKey}" must use an entity with the same moduleKey created by defineEntity().`
    )
  }

  if (
    ![additionalActions, additionalCapabilities, declaredDependencies].every(
      Array.isArray
    )
  ) {
    throw new ConfigurationError(
      `Module "${moduleKey}" requires actions, capabilities and dependencies to be arrays.`
    )
  }
  const actions: string[] = []
  const capabilities: string[] = []
  const routes = entity?.routes
  if (entity && routes) {
    // Mutation handlers also read the committed or pre-mutation record under
    // the same "read" policy. The route flags separately describe the endpoints.
    if (
      routes.list ||
      routes.detail ||
      routes.create ||
      routes.update ||
      routes.delete
    ) {
      actions.push("read")
    }
    if (routes.create) actions.push("create")
    if (routes.update) actions.push("update")
    if (routes.delete) actions.push("delete")
    const { key } = resolveCapabilityKey(entity.policy)
    if (key !== undefined) capabilities.push(key)
  }
  const abacCatalog = defineAbacModule({
    moduleKey,
    actions: [...actions, ...additionalActions],
    capabilities: [...capabilities, ...additionalCapabilities],
    fields,
  })
  assertAbacCatalog(abacCatalog)

  // Project only policy data from each field, even when a caller's objects
  // carry additional properties (for example, methods on a schema object).
  for (const [key, field] of Object.entries(abacCatalog.fields)) {
    abacCatalog.fields[key] = {
      key: field.key,
      type: field.type,
      operators: [...field.operators],
    }
  }

  const dependencies = Array.from(declaredDependencies, (dependency) => {
    if (!dependency || typeof dependency !== "object") {
      throw new ConfigurationError(
        `Module "${moduleKey}" requires each dependency to be an object.`
      )
    }
    const { key, sourceModule, action } = dependency
    if (
      typeof key !== "string" ||
      key.length === 0 ||
      typeof sourceModule !== "string" ||
      sourceModule.length === 0 ||
      (action !== undefined &&
        (typeof action !== "string" || action.length === 0))
    ) {
      throw new ConfigurationError(
        `Module "${moduleKey}" requires non-empty dependency keys, source modules and optional actions.`
      )
    }
    return { key, sourceModule, ...(action !== undefined ? { action } : {}) }
  })

  return cloneAndFreezeDefinition({
    [MODULE_ACCESS_BRAND]: true,
    abacCatalog,
    ...(routes !== undefined ? { routes } : {}),
    dependencies,
  } satisfies ModuleAccessDefinition)
}

function assertUniqueKeys(
  moduleKey: string,
  kind: string,
  keys: readonly string[]
): void {
  const seen = new Set<string>()
  for (const key of keys) {
    if (seen.has(key)) {
      throw new ConfigurationError(
        `Module "${moduleKey}" declares duplicate ${kind} key "${key}".`
      )
    }
    seen.add(key)
  }
}

/** Builds an isolated catalog from the module definitions selected by the host. */
export function buildAccessRegistry(
  modules: readonly ModuleAccessDefinition[]
): AccessRegistry {
  const abacCatalogs = Object.create(null) as Record<
    string,
    BrandedAbacModuleCatalog
  >

  for (const definition of modules) {
    if (
      !definition ||
      !Object.hasOwn(definition, MODULE_ACCESS_BRAND) ||
      definition[MODULE_ACCESS_BRAND] !== true
    ) {
      throw new ConfigurationError(
        "Access registry requires modules created by defineModuleAccess()."
      )
    }
    const { moduleKey, actions, capabilities } = definition.abacCatalog
    if (Object.hasOwn(abacCatalogs, moduleKey)) {
      throw new ConfigurationError(
        `Duplicate access module key "${moduleKey}".`
      )
    }
    assertUniqueKeys(moduleKey, "action", actions)
    assertUniqueKeys(moduleKey, "capability", capabilities)
    assertUniqueKeys(
      moduleKey,
      "dependency",
      definition.dependencies.map(({ key }) => key)
    )
    abacCatalogs[moduleKey] = definition.abacCatalog
  }

  const frontendCatalog = modules.map((definition): FrontendAccessModule => {
    const { moduleKey, actions, capabilities, fields } = definition.abacCatalog
    const { dependencies, routes } = definition
    for (const { key, sourceModule, action } of dependencies) {
      const target = abacCatalogs[sourceModule]
      if (
        !target ||
        (action !== undefined && !target.actions.includes(action))
      ) {
        const targetKey =
          action === undefined ? sourceModule : `${sourceModule}:${action}`
        throw new ConfigurationError(
          `Module "${moduleKey}" has unresolved dependency "${key}" targeting "${targetKey}".`
        )
      }
    }
    return Object.freeze({
      moduleKey,
      actions,
      capabilities,
      fields,
      ...(routes !== undefined ? { routes } : {}),
      dependencies,
    })
  })

  return Object.freeze({
    frontendCatalog: Object.freeze(frontendCatalog),
    abacCatalogs: Object.freeze(abacCatalogs),
  })
}
