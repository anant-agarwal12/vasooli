import { callProvider, type Fetch, type Sender, type SendResult } from './types'

// WhatsApp Cloud API straight from Meta. Used with Meta's free test number, so a person can
// test with their own phones before the client's number is ready. Results come only by webhook,
// which needs a web server, so messages stay "Sent" here.

const AUTH = new Set([0, 3, 10, 190, 200, 131005])
const TRY_LATER = new Set([2, 4, 80007, 130429, 131016, 131056])

/** Reads a Meta reply. Exported for tests. */
export function readMetaReply(r: { http: number; json: unknown }): SendResult {
  const j = (r.json ?? {}) as {
    messages?: { id?: string }[]
    error?: { code?: number; message?: string }
  }
  const id = j.messages?.[0]?.id
  if (r.http === 200 && id) return { ok: true, providerMessageId: id }
  if (!j.error || typeof j.error.code !== 'number') {
    return { ok: false, kind: 'unknown', reason: `Unclear reply from WhatsApp (${r.http})` }
  }
  const code = j.error.code
  const reason = `${String(j.error.message ?? 'WhatsApp refused it').slice(0, 160)}`
  if (AUTH.has(code) || (code >= 200 && code <= 299)) return { ok: false, kind: 'auth', reason }
  if (code === 131042) return { ok: false, kind: 'balance', reason }
  // A refusal for load: it was not accepted, so trying again later is safe.
  if (TRY_LATER.has(code)) return { ok: false, kind: 'network', reason }
  // 1 can be a server error after it was accepted: unclear, like 131000.
  if (code === 1 || code === 131000) return { ok: false, kind: 'unknown', reason }
  if (code === 131026 || code === 131030) return { ok: false, kind: 'bad_number', reason }
  return { ok: false, kind: 'rejected', reason }
}

export function metaWhatsapp(o: {
  token: string
  phoneNumberId: string
  language: string
  fetch: Fetch
}): Sender {
  return {
    id: 'meta-whatsapp',
    channel: 'whatsapp',
    needsTemplate: true,
    async send(m) {
      if (m.kind === 'overdue') {
        return { ok: false, kind: 'rejected', reason: 'Overdue reminders never go by WhatsApp' }
      }
      // Meta's ready-made hello_world template takes no values; it is handy for a first test.
      const parameters =
        m.templateId === 'hello_world'
          ? []
          : m.values.map((v) => ({ type: 'text', text: v.trim() || '-' }))
      const body = {
        messaging_product: 'whatsapp',
        to: `+${m.mobile}`,
        type: 'template',
        template: {
          name: m.templateId,
          language: { code: o.language || 'en' },
          ...(parameters.length ? { components: [{ type: 'body', parameters }] } : {})
        }
      }
      const r = await callProvider(
        o.fetch,
        `https://graph.facebook.com/v23.0/${encodeURIComponent(o.phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${o.token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body)
        }
      )
      return 'http' in r ? readMetaReply(r) : r
    }
  }
}
