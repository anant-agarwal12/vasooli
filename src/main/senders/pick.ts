import type { Channel } from '../../core/reminders'
import type { SendMode } from '../../shared/api'
import type { SendingSetup } from '../../shared/schemas'
import { fast2smsSms, fast2smsWhatsapp } from './fast2sms'
import { metaWhatsapp } from './meta'
import { simulateSender } from './simulate'
import type { Fetch, Sender } from './types'

export type SenderContext = {
  setup: SendingSetup
  /** Reads a saved key. null when not saved. */
  key: (name: 'fast2sms' | 'meta') => string | null
  fetch: Fetch
}

/**
 * The only place a sender is chosen. Simulate never reaches a provider. The SMS test route `q`
 * skips DLT, so it is used only in Test numbers mode; Live always uses `dlt`.
 * Returns null when this channel is not set up, and the messages wait with a warning.
 */
export function pickSender(mode: SendMode, channel: Channel, c: SenderContext): Sender | null {
  if (mode === 'simulate') return simulateSender(channel)
  if (channel === 'sms') {
    const key = c.key('fast2sms')
    if (!key) return null
    if (mode === 'test') return fast2smsSms({ key, route: 'q', senderId: '', fetch: c.fetch })
    if (!c.setup.smsSenderId) return null
    return fast2smsSms({ key, route: 'dlt', senderId: c.setup.smsSenderId, fetch: c.fetch })
  }
  return whatsapp(c)
}

function whatsapp(c: SenderContext): Sender | null {
  const phoneNumberId = c.setup.whatsappPhoneNumberId
  if (!phoneNumberId) return null
  if (c.setup.whatsappProvider === 'fast2sms') {
    const key = c.key('fast2sms')
    return key ? fast2smsWhatsapp({ key, phoneNumberId, fetch: c.fetch }) : null
  }
  if (c.setup.whatsappProvider === 'meta') {
    const token = c.key('meta')
    return token
      ? metaWhatsapp({ token, phoneNumberId, language: c.setup.whatsappLanguage, fetch: c.fetch })
      : null
  }
  return null
}

/** The sender that sent a message, to ask for its result later, whatever the mode is now. */
export function senderById(id: string, c: SenderContext): Sender | null {
  const key = c.key('fast2sms')
  if (id === 'fast2sms-sms-q' || id === 'fast2sms-sms-dlt') {
    return key ? fast2smsSms({ key, route: 'q', senderId: '', fetch: c.fetch }) : null
  }
  if (id === 'fast2sms-whatsapp') {
    return key
      ? fast2smsWhatsapp({ key, phoneNumberId: c.setup.whatsappPhoneNumberId, fetch: c.fetch })
      : null
  }
  return null
}
