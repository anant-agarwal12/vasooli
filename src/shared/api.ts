import { z } from 'zod'

/**
 * Every call the window can make to the main process.
 * `inputs` holds the Zod check for each call's input; `ApiOutputs` holds what it returns.
 * The main process checks every input against `inputs` before running the call.
 */
export const inputs = {
  'app.info': z.void()
}

export type AppInfo = { mode: SendMode; previousStart: string | null }
export type SendMode = 'simulate' | 'test' | 'live'

export type ApiOutputs = {
  'app.info': AppInfo
}

export type Method = keyof typeof inputs
export type ApiIn<M extends Method> = z.input<(typeof inputs)[M]>
export type ApiOut<M extends Method> = ApiOutputs[M]
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** What the preload script puts on `window.api`. */
export type Bridge = {
  call(method: string, input: unknown): Promise<ApiResult<unknown>>
  onChanged(listener: () => void): () => void
}
