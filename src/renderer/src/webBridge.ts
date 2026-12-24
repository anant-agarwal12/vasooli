import type { ApiResult, Bridge } from '../../shared/api'

// In a web browser there is no Electron bridge. This gives the page the same two functions,
// over the local web address the app serves. The token comes in the page itself.

const token = (): string =>
  document.querySelector<HTMLMetaElement>('meta[name="vasooli-token"]')?.content ?? ''

/** Lets the person choose the Excel sheet in the browser, then hands it to the app. */
function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.xlsx,.xls,.csv'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

async function post(
  method: string,
  input: unknown
): Promise<ApiResult<unknown> & { download?: string | null }> {
  const res = await fetch('/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vasooli-token': token() },
    body: JSON.stringify({ method, input })
  })
  if (!res.ok) return { ok: false, error: 'The app is not answering. Is Vasooli running?' }
  return res.json()
}

export function installWebBridge(): void {
  const bridge: Bridge = {
    async call(method, input) {
      try {
        if (method === 'import.choose') {
          const file = await pickFile()
          if (!file) return { ok: true, data: null }
          await fetch('/upload', {
            method: 'POST',
            headers: { 'x-vasooli-token': token(), 'x-file-name': file.name },
            body: file
          })
        }
        const r = await post(method, input)
        if (r.download) {
          const a = document.createElement('a')
          a.href = `/download/${r.download}?token=${token()}`
          a.download = ''
          document.body.append(a)
          a.click()
          a.remove()
        }
        return r
      } catch {
        return { ok: false, error: 'The app is not answering. Is Vasooli running?' }
      }
    },
    onChanged(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  // One shared event stream for the whole page. A stream per list used up the browser's
  // 6 connections to this address, and then button calls waited in a queue.
  const listeners = new Set<() => void>()
  const events = new EventSource(`/events?token=${token()}`)
  events.onmessage = () => listeners.forEach((l) => l())
  ;(window as { api?: Bridge }).api = bridge
}
