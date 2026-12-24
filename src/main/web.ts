import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { dispatch, type Handlers } from './ipc'

// Serves the app as a web page on this PC only (127.0.0.1). The page talks to the same checked
// calls as the window. A secret token, put into the page when it is served, stops other web
// sites and programs from using the calls; the Host check stops DNS tricks.

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
}
const MAX_API = 5 * 1024 * 1024
const MAX_UPLOAD = 50 * 1024 * 1024

export type WebFile = { name: string; data: Uint8Array }

export function startWeb(o: {
  port: number
  root: string
  handlers: () => Handlers
  log: (line: string) => void
}): {
  url: string
  notify: () => void
  /** The file the page uploaded just before asking to import, if any. */
  takeUpload: () => WebFile | null
  /** Hands a file to the page as a download, after the call that made it. */
  offerDownload: (f: WebFile) => void
} {
  const token = randomBytes(24).toString('hex')
  const hosts = new Set([`127.0.0.1:${o.port}`, `localhost:${o.port}`])
  const listeners = new Set<ServerResponse>()
  let upload: WebFile | null = null
  let pendingDownload: string | null = null
  const downloads = new Map<string, WebFile>()

  const body = (req: IncomingMessage, max: number): Promise<Buffer> =>
    new Promise((resolve, reject) => {
      const parts: Buffer[] = []
      let size = 0
      req.on('data', (c: Buffer) => {
        size += c.length
        if (size > max) {
          reject(new Error('Too large'))
          req.destroy()
        } else parts.push(c)
      })
      req.on('end', () => resolve(Buffer.concat(parts)))
      req.on('error', reject)
    })

  const send = (
    res: ServerResponse,
    code: number,
    type: string,
    data: string | Uint8Array
  ): void => {
    res.writeHead(code, {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY'
    })
    res.end(data)
  }

  async function serveFile(res: ServerResponse, path: string): Promise<void> {
    const file = normalize(join(o.root, path === '/' ? 'index.html' : decodeURIComponent(path)))
    if (!file.startsWith(normalize(o.root) + sep)) return send(res, 404, 'text/plain', 'Not found')
    try {
      let data: Buffer | string = await readFile(file)
      if (file.endsWith('index.html')) {
        data = data
          .toString('utf8')
          .replace('</head>', `<meta name="vasooli-token" content="${token}" /></head>`)
      }
      send(res, 200, TYPES[extname(file)] ?? 'application/octet-stream', data)
    } catch {
      send(res, 404, 'text/plain', 'Not found')
    }
  }

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://x')
      if (!hosts.has(req.headers.host ?? '')) return send(res, 403, 'text/plain', 'Forbidden')
      const authed =
        req.headers['x-vasooli-token'] === token || url.searchParams.get('token') === token
      if (
        url.pathname.startsWith('/api') ||
        url.pathname.startsWith('/events') ||
        url.pathname.startsWith('/download')
      ) {
        if (!authed) return send(res, 403, 'text/plain', 'Forbidden')
      }

      if (url.pathname === '/api' && req.method === 'POST') {
        const { method, input } = JSON.parse((await body(req, MAX_API)).toString('utf8')) as {
          method: unknown
          input: unknown
        }
        pendingDownload = null
        const result = await dispatch(o.handlers(), method, input)
        const download = pendingDownload
        pendingDownload = null
        return send(res, 200, 'application/json', JSON.stringify({ ...result, download }))
      }
      if (url.pathname === '/upload' && req.method === 'POST') {
        if (req.headers['x-vasooli-token'] !== token)
          return send(res, 403, 'text/plain', 'Forbidden')
        const name = String(req.headers['x-file-name'] ?? 'sheet.xlsx').replace(/[^\w. ()-]/g, '_')
        upload = { name, data: new Uint8Array(await body(req, MAX_UPLOAD)) }
        return send(res, 200, 'application/json', '{"ok":true}')
      }
      if (url.pathname === '/events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive'
        })
        res.write('retry: 2000\n\n')
        listeners.add(res)
        req.on('close', () => listeners.delete(res))
        return
      }
      if (url.pathname.startsWith('/download/')) {
        const id = url.pathname.slice('/download/'.length)
        const f = downloads.get(id)
        if (!f) return send(res, 404, 'text/plain', 'Not found')
        downloads.delete(id)
        res.writeHead(200, {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="${f.name}"`,
          'cache-control': 'no-store'
        })
        return res.end(f.data)
      }
      if (req.method === 'GET') return serveFile(res, url.pathname)
      send(res, 404, 'text/plain', 'Not found')
    })().catch((e: Error) => {
      o.log(`[web] ${e.message}`)
      if (!res.headersSent) send(res, 400, 'text/plain', 'Bad request')
      else res.destroy() // never leave the page waiting
    })
  })
  server.listen(o.port, '127.0.0.1')

  return {
    url: `http://127.0.0.1:${o.port}/`,
    notify: () => {
      for (const l of listeners) l.write('data: changed\n\n')
    },
    takeUpload: () => {
      const f = upload
      upload = null
      return f
    },
    offerDownload: (f) => {
      const id = randomBytes(12).toString('hex')
      downloads.set(id, f)
      pendingDownload = id
    }
  }
}
