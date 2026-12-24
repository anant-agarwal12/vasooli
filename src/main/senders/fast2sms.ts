import {
  callProvider,
  type DeliveryStatus,
  type Fetch,
  type Sender,
  type SendResult
} from './types'

// Fast2SMS: one key for SMS and WhatsApp. Its docs show no error replies, so anything we do
// not recognise is treated as unclear, never as failed (BUILD_PLAN Phase 5).

const BASE = 'https://www.fast2sms.com/dev'
const ten = (mobile: string): string => mobile.slice(-10)
const text = (v: unknown): string => (Array.isArray(v) ? v.join(' ') : String(v ?? ''))

/** Reads a Fast2SMS send reply. Exported for tests. */
export function readSendReply(r: { http: number; json: unknown; raw?: string }): SendResult {
  const j = (r.json ?? {}) as Record<string, unknown>
  const id = j['request_id']
  if ((j['return'] === true || j['status'] === true) && typeof id === 'string' && id) {
    return { ok: true, providerMessageId: id }
  }
  const msg = text(j['message']).slice(0, 200)
  const code = Number(j['status_code'])
  if (r.http === 401 || r.http === 403 || code === 412 || /auth|api key|authori[sz]/i.test(msg)) {
    return { ok: false, kind: 'auth', reason: msg || 'The Fast2SMS key was refused' }
  }
  // "You need to complete one transaction of 100 INR or more before using API route." (seen live)
  if (code === 416 || /balance|wallet|recharge|complete one transaction/i.test(msg)) {
    return { ok: false, kind: 'balance', reason: msg || 'Fast2SMS balance is empty' }
  }
  if (j['return'] === false || j['status'] === false) {
    if (/number/i.test(msg)) return { ok: false, kind: 'bad_number', reason: msg }
    return { ok: false, kind: 'rejected', reason: msg || 'Fast2SMS refused the message' }
  }
  // Keep the provider's own words so staff can see why; long numbers hidden, HTML stripped.
  const said = (msg || (r.raw ?? '').replace(/<[^>]*>/g, ' '))
    .replace(/\d{6,}/g, '…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  return {
    ok: false,
    kind: 'unknown',
    reason: `Unclear reply from Fast2SMS (${r.http})${said ? `: ${said}` : ''}`
  }
}

/** Finds a status word anywhere in a delivery report and maps it. Exported for tests. */
export function readStatus(json: unknown): DeliveryStatus | null {
  const found: string[] = []
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (/^status$/i.test(k) && typeof x === 'string') found.push(x)
        else walk(x)
      }
    }
  }
  walk(json)
  const s = found.join(' ').toLowerCase()
  if (/\bread\b/.test(s)) return 'read'
  if (/deliver/.test(s) && !/undeliver/.test(s)) return 'delivered'
  if (/fail|undeliver|reject|expire|invalid|blocked|dnd/.test(s)) return 'failed'
  if (/\bsent\b/.test(s)) return 'sent'
  return null // "accepted", "pending" or something new: no change
}

async function status(fetchFn: Fetch, key: string, path: string): Promise<DeliveryStatus | null> {
  const r = await callProvider(fetchFn, `${BASE}/${path}`, { headers: { authorization: key } })
  return 'http' in r && r.http === 200 ? readStatus(r.json) : null
}

/**
 * SMS. Route `q` sends the text as it is and skips DLT, so it is only for test numbers.
 * Route `dlt` sends an approved template with the sender name. Only `pickSender` chooses.
 */
export function fast2smsSms(o: {
  key: string
  route: 'q' | 'dlt'
  senderId: string
  fetch: Fetch
}): Sender {
  return {
    id: `fast2sms-sms-${o.route}`,
    channel: 'sms',
    needsTemplate: o.route === 'dlt',
    async send(m) {
      const params: Record<string, string> =
        o.route === 'q'
          ? { route: 'q', message: m.body, numbers: ten(m.mobile) }
          : {
              route: 'dlt',
              sender_id: o.senderId,
              message: m.templateId,
              variables_values: m.values.join('|'),
              numbers: ten(m.mobile)
            }
      if (o.route === 'dlt' && (!o.senderId || !m.templateId)) {
        return { ok: false, kind: 'rejected', reason: 'No sender name or template ID in Settings' }
      }
      // GET, as the provider's docs show. The address holds customer details: never log it.
      const r = await callProvider(o.fetch, `${BASE}/bulkV2?${new URLSearchParams(params)}`, {
        headers: { authorization: o.key }
      })
      return 'http' in r ? readSendReply(r) : r
    },
    fetchStatus: (id) => status(o.fetch, o.key, `dlr/${encodeURIComponent(id)}`)
  }
}

/** WhatsApp through Fast2SMS, with a number connected to its WhatsApp section. */
export function fast2smsWhatsapp(o: { key: string; phoneNumberId: string; fetch: Fetch }): Sender {
  return {
    id: 'fast2sms-whatsapp',
    channel: 'whatsapp',
    needsTemplate: true,
    async send(m) {
      if (m.kind === 'overdue') {
        return { ok: false, kind: 'rejected', reason: 'Overdue reminders never go by WhatsApp' }
      }
      const q = new URLSearchParams({
        message_id: m.templateId,
        phone_number_id: o.phoneNumberId,
        numbers: ten(m.mobile),
        variables_values: m.values.join('|')
      })
      const r = await callProvider(o.fetch, `${BASE}/whatsapp?${q}`, {
        headers: { authorization: o.key }
      })
      return 'http' in r ? readSendReply(r) : r
    },
    fetchStatus: (id) => status(o.fetch, o.key, `whatsapp/${encodeURIComponent(id)}`)
  }
}
