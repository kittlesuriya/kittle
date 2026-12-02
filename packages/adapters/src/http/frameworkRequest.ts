import type { ValidationSchema } from "kittle-core/ports"
import {
  parseJsonBodySafely,
  parseUniqueQueryParameters,
} from "./requestBody"

export type ScopedFrameworkValidation = {
  params?: ValidationSchema
  query?: ValidationSchema
  body?: ValidationSchema
  bodyMaxBytes?: number
}

export type ScopedFrameworkValidatedContext = {
  validatedParams?: unknown
  validatedQuery?: unknown
  validatedBody?: unknown
}

export async function enrichValidatedContext(args: {
  request: Request
  context?: { params?: Promise<unknown> }
  validation?: ScopedFrameworkValidation
}): Promise<ScopedFrameworkValidatedContext> {
  const validatedParams = args.validation?.params
    ? args.validation.params.parse(
        args.context?.params ? await args.context.params : undefined
      )
    : undefined

  const queryObject = parseUniqueQueryParameters(args.request)
  const validatedQuery = args.validation?.query
    ? args.validation.query.parse(queryObject)
    : undefined

  const validatedBody = await parseJsonBodySafely(
    args.request,
    args.validation?.body,
    args.validation?.bodyMaxBytes
  )

  return { validatedParams, validatedQuery, validatedBody }
}
