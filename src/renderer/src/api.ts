import type { ApiIn, ApiOut, Method } from '../../shared/api'

/** Typed call to the main process. Throws an Error with a plain-words message on failure. */
export async function call<M extends Method>(
  method: M,
  ...args: ApiIn<M> extends void ? [] : [ApiIn<M>]
): Promise<ApiOut<M>> {
  const result = await window.api.call(method, args[0])
  if (!result.ok) throw new Error(result.error)
  return result.data as ApiOut<M>
}
