import type { Channel, ReminderKind } from '../../core/reminders'

export type OutgoingMessage = {
  id: number
  kind: ReminderKind | 'test'
  channel: Channel
  /** '91' + 10 digits */
  mobile: string
  body: string
  /** The template's values in the order the provider expects. */
  variables: Record<string, string>
}

export type SendResult =
  | { ok: true; providerMessageId: string }
  | {
      ok: false
      reason: string
      kind: 'bad_number' | 'auth' | 'balance' | 'network' | 'rejected' | 'unknown'
    }

/** WhatsApp, SMS and later AI calls all sit behind this (N3). */
export interface Sender {
  channel: Channel | 'call'
  /** True for the simulate sender: nothing leaves the PC. */
  simulated?: boolean
  send(m: OutgoingMessage): Promise<SendResult>
  fetchStatus?(providerMessageId: string): Promise<'sent' | 'delivered' | 'read' | 'failed'>
}
