import type { Channel } from '../../core/reminders'
import type { Sender } from './types'

/** Pretends to send. Used in Simulate mode, which every new install starts in. */
export function simulateSender(channel: Channel): Sender {
  return {
    id: 'simulate',
    channel,
    simulated: true,
    send: async (m) => ({ ok: true, providerMessageId: `sim-${m.id}` })
  }
}
