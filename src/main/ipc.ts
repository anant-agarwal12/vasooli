import { ipcMain } from 'electron'
import { inputs, type ApiIn, type ApiOut, type ApiResult, type Method } from '../shared/api'

export type Handlers = { [M in Method]: (input: ApiIn<M>) => ApiOut<M> | Promise<ApiOut<M>> }

/** Plain-words message for staff. Zod errors become "Field: problem". */
function toMessage(e: unknown): string {
  if (e && typeof e === 'object' && 'issues' in e && Array.isArray(e.issues)) {
    return (e.issues as { path: PropertyKey[]; message: string }[])
      .map((i) =>
        i.path.length ? `${String(i.path[i.path.length - 1])}: ${i.message}` : i.message
      )
      .join('\n')
  }
  return e instanceof Error ? e.message : String(e)
}

export function registerIpc(handlers: Handlers): void {
  ipcMain.handle(
    'api',
    async (_event, method: unknown, input: unknown): Promise<ApiResult<unknown>> => {
      try {
        if (typeof method !== 'string' || !(method in inputs)) throw new Error('Unknown action')
        const m = method as Method
        const parsed = inputs[m].parse(input)
        // The input was checked against this method's schema just above, so the cast is safe.
        const run = handlers[m] as (i: unknown) => unknown
        return { ok: true, data: await run(parsed) }
      } catch (e) {
        console.error(`[ipc] ${String(method)} failed:`, e instanceof Error ? e.message : e)
        return { ok: false, error: toMessage(e) }
      }
    }
  )
}
