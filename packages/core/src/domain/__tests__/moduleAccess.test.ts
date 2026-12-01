import { describe, expect, it } from "vitest"
import { defineEntity } from "../../entity"
import {
  assertAbacCatalog,
  buildAccessRegistry,
  defineModuleAccess,
  normalizeAbacPolicy,
  type AbacPolicy,
} from ".."

const departmentEntity = defineEntity({
  moduleKey: "tenant.departments",
  entity: {
    name: "department",
    fields: {
      id: { type: "string" },
      tenantId: { type: "string" },
      name: { type: "string" },
      version: { type: "number" },
    },
    tenantField: "tenantId",
    versionField: "version",
  },
  routes: { list: false, detail: false, create: false, delete: false },
  tenantScoping: { mode: "scoped" },
  policy: { customCapabilityKey: "manage-departments" },
  validation: {
    updateBody: {
      parse: (input: unknown) => input,
      parseAsync: (input: unknown) => Promise.resolve(input),
    },
  },
})

const departments = defineModuleAccess({
  moduleKey: "tenant.departments",
  entity: departmentEntity,
  fields: {
    name: { key: "name", type: "string", operators: ["equals", "notEquals"] },
  },
})

const departmentOptions = {
  key: "departments-options",
  sourceModule: "tenant.departments",
  action: "read",
}

const usersInput = {
  moduleKey: "tenant.users",
  actions: ["read"],
  capabilities: ["send-user-otp"],
  dependencies: [departmentOptions],
}

const users = defineModuleAccess(usersInput)

describe("module access registry", () => {
  it("derives matching policy metadata and a JSON-serializable frontend catalog", () => {
    const { frontendCatalog, abacCatalogs } = buildAccessRegistry([
      users,
      departments,
    ])

    expect(frontendCatalog).toEqual([
      {
        moduleKey: "tenant.users",
        actions: ["read"],
        capabilities: ["send-user-otp"],
        fields: {},
        dependencies: [departmentOptions],
      },
      {
        moduleKey: "tenant.departments",
        actions: ["read", "update"],
        capabilities: ["manage-departments"],
        fields: {
          name: {
            key: "name",
            type: "string",
            operators: ["equals", "notEquals"],
          },
        },
        routes: {
          list: false,
          detail: false,
          create: false,
          update: true,
          delete: false,
        },
        dependencies: [],
      },
    ])
    expect(JSON.parse(JSON.stringify(frontendCatalog))).toEqual(frontendCatalog)

    for (const {
      moduleKey,
      actions,
      capabilities,
      fields,
    } of frontendCatalog) {
      const abacCatalog = abacCatalogs[moduleKey]!
      assertAbacCatalog(abacCatalog)
      expect({
        moduleKey: abacCatalog.moduleKey,
        actions: abacCatalog.actions,
        capabilities: abacCatalog.capabilities,
        fields: abacCatalog.fields,
      }).toEqual({
        moduleKey,
        actions,
        capabilities,
        fields,
      })
      expect(abacCatalog).not.toHaveProperty("dependencies")
    }
  })

  it("accepts declared grants and rejects dependency keys and crossed grant types", () => {
    const { abacCatalogs } = buildAccessRegistry([departments, users])
    const policy: AbacPolicy = {
      moduleKey: "tenant.users",
      source: { policyId: "users-policy", scopeType: "tenant_default" },
      effect: "allow",
      priority: 1,
      payload: {
        actions: ["read"],
        capabilities: ["send-user-otp"],
        conditions: {
          version: 2,
          systemScope: { logic: "AND", conditions: [] },
          userFilters: { logic: "AND", conditions: [] },
        },
      },
    }
    const normalize = (payload: AbacPolicy["payload"]) =>
      normalizeAbacPolicy({
        policy: { ...policy, payload },
        catalog: abacCatalogs["tenant.users"]!,
        context: { tenantId: "tenant-1", userId: "user-1" },
      })

    expect(normalize(policy.payload)).toMatchObject({ success: true })
    expect(
      normalize({
        ...policy.payload,
        actions: ["departments-options", "send-user-otp"],
        capabilities: ["departments-options", "read"],
      })
    ).toMatchObject({
      success: false,
      errors: [
        { path: "actions", message: "Unknown action: departments-options" },
        { path: "actions", message: "Unknown action: send-user-otp" },
        {
          path: "capabilities",
          message: "Unknown capability: departments-options",
        },
        { path: "capabilities", message: "Unknown capability: read" },
      ],
    })
  })

  it("rejects two definitions with the same module key", () => {
    const duplicate = defineModuleAccess({ moduleKey: "tenant.departments" })
    expect(() => buildAccessRegistry([departments, duplicate])).toThrow(
      /duplicate access module key "tenant\.departments"/i
    )
  })

  it.each([
    ["action", { actions: ["read", "read"] }, "read"],
    [
      "capability",
      { capabilities: ["send-user-otp", "send-user-otp"] },
      "send-user-otp",
    ],
    [
      "dependency",
      { dependencies: [departmentOptions, departmentOptions] },
      "departments-options",
    ],
  ] as const)("rejects a duplicated %s key", (kind, overrides, key) => {
    const invalidUsers = defineModuleAccess({ ...usersInput, ...overrides })

    expect(() => buildAccessRegistry([departments, invalidUsers])).toThrow(
      `duplicate ${kind} key "${key}"`
    )
  })

  it("requires the dependency source in each explicit registry", () => {
    const complete = buildAccessRegistry([users, departments])

    expect(() => buildAccessRegistry([users])).toThrow(
      /unresolved dependency "departments-options" targeting "tenant\.departments:read"/
    )
    expect(Object.keys(complete.abacCatalogs)).toEqual([
      "tenant.users",
      "tenant.departments",
    ])
  })

  it("does not resolve an action reference to a source capability", () => {
    const invalidUsers = defineModuleAccess({
      ...usersInput,
      dependencies: [{ ...departmentOptions, action: "manage-departments" }],
    })

    expect(() => buildAccessRegistry([departments, invalidUsers])).toThrow(
      /unresolved dependency "departments-options" targeting "tenant\.departments:manage-departments"/
    )
  })
})
