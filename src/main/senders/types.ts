import type { Channel, ReminderKind } from '../../core/reminders'

export type OutgoingMessage = {
  id: number
  kind: ReminderKind | 'test'
  channel: Channel
  /** '91' + 10 digits */
  mobile: string
  /** The full text. Only the SMS test route sends this as it is. */
  body: string
  /** The approved template ID at the provider, from Settings. Empty when not set. */
  templateId: string
  /** The template's values in the order its {words} appear. */
  values: string[]
}

export type SendResult =
  | { ok: true; providerMessageId: string }
  | {
      ok: false
      reason: string
      /**
       * bad_number, rejected: the provider clearly refused it. auth, balance: stop all sending.
       * network: the request never reached the provider, so trying again is safe.
       * unknown: it may have been accepted. Never resend by itself.
       */
      kind: 'bad_number' | 'auth' | 'balance' | 'network' | 'rejected' | 'unknown'
    }

export type DeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed'

/** WhatsApp, SMS and later AI calls all sit behind this (N3). */
export interface Sender {
  /** Saved on each message, so its result can be asked for later. */
  id: string
  channel: Channel | 'call'
  /** True for the simulate sender: nothing leaves the PC. */
  simulated?: boolean
  /** True when the provider needs an approved template ID to send. */
  needsTemplate?: boolean
  send(m: OutgoingMessage): Promise<SendResult>
  /** null means no news yet, or a reply we do not understand. */
  fetchStatus?(providerMessageId: string): Promise<DeliveryStatus | null>
}

export type Fetch = typeof fetch

/** Errors where the request never left this PC, so sending again cannot make a duplicate. */
const NEVER_SENT = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ENETUNREACH',
  'EHOSTUNREACH'
])

/**
 * Calls the provider. Returns the reply as JSON, or a SendResult when the call itself failed.
 * Never logs the address: it holds customer details.
 */
export async function callProvider(
  fetchFn: Fetch,
  url: string,
  init: RequestInit
): Promise<{ http: number; json: unknown; raw: string } | Extract<SendResult, { ok: false }>> {
  let res: Response
  try {
    res = await fetchFn(url, init)
  } catch (e) {
    const code = String((e as { cause?: { code?: string } }).cause?.code ?? '')
    if (NEVER_SENT.has(code))
      return { ok: false, kind: 'network', reason: 'No internet connection' }
    return { ok: false, kind: 'unknown', reason: 'The connection broke while sending' }
  }
  const text = await res.text().catch(() => '')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return { http: res.status, json, raw: text }
}
