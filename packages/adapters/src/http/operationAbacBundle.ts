import type { AbacBundle } from "../server"

const operationAbacBundles = new WeakMap<object, AbacBundle>()

export function bindOperationAbacBundle(
  request: object,
  bundle: AbacBundle | null
): void {
  if (bundle) operationAbacBundles.set(request, bundle)
}

export function resolveOperationAbacBundle(operation: {
  request?: object | undefined
}): AbacBundle | undefined {
  return operation.request
    ? operationAbacBundles.get(operation.request)
    : undefined
}
