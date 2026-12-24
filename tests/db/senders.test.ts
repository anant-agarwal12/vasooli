import { describe, expect, it } from 'vitest'
import {
  fast2smsSms,
  fast2smsWhatsapp,
  readSendReply,
  readStatus
} from '../../src/main/senders/fast2sms'
import { metaWhatsapp, readMetaReply } from '../../src/main/senders/meta'
import { pickSender, type SenderContext } from '../../src/main/senders/pick'
import { callProvider, type Fetch, type OutgoingMessage } from '../../src/main/senders/types'
import { DEFAULT_SETUP } from '../../src/shared/schemas'

// No test ever calls a real provider: every call goes to this fake.
function fakeFetch(reply: unknown, http = 200): Fetch & { urls: string[]; inits: RequestInit[] } {
  const urls: string[] = []
  const inits: RequestInit[] = []
  const f = (async (url: string, init: RequestInit) => {
    urls.push(url)
    inits.push(init)
    return new Response(JSON.stringify(reply), { status: http })
  }) as unknown as Fetch & { urls: string[]; inits: RequestInit[] }
  f.urls = urls
  f.inits = inits
  return f
}

const msg: OutgoingMessage = {
  id: 1,
  kind: 'due_today',
  channel: 'sms',
  mobile: '919876543210',
  body: 'Dear Test, your EMI is due today.',
  templateId: '111111',
  values: ['Test', '5,000']
}

const ctx = (
  over: Partial<SenderContext['setup']> = {},
  keys = { fast2sms: 'K', meta: 'T' }
): SenderContext => ({
  setup: { ...DEFAULT_SETUP, ...over },
  key: (n) => keys[n] ?? null,
  fetch: fakeFetch({})
})

describe('choosing a sender', () => {
  it('Simulate never reaches a provider', () => {
    expect(pickSender('simulate', 'sms', ctx())?.simulated).toBe(true)
    expect(pickSender('simulate', 'whatsapp', ctx())?.simulated).toBe(true)
  })

  it('the SMS test route is used only in Test numbers mode; Live uses DLT', () => {
    expect(pickSender('test', 'sms', ctx())?.id).toBe('fast2sms-sms-q')
    expect(pickSender('live', 'sms', ctx())).toBeNull() // no sender name: waits, never falls back to q
    expect(pickSender('live', 'sms', ctx({ smsSenderId: 'ROOPAL' }))?.id).toBe('fast2sms-sms-dlt')
  })

  it('nothing is set up without a key', () => {
    expect(pickSender('test', 'sms', ctx({}, { fast2sms: '', meta: '' }))).toBeNull()
    expect(pickSender('test', 'whatsapp', ctx())).toBeNull()
    expect(
      pickSender(
        'test',
        'whatsapp',
        ctx({ whatsappProvider: 'meta', whatsappPhoneNumberId: '123456' })
      )?.id
    ).toBe('meta-whatsapp')
  })
})

describe('Fast2SMS', () => {
  it('test route sends the text, DLT route sends the template and values', async () => {
    const f = fakeFetch({ return: true, request_id: 'r1', message: ['Message sent successfully'] })
    const q = await fast2smsSms({ key: 'K', route: 'q', senderId: '', fetch: f }).send(msg)
    expect(q).toEqual({ ok: true, providerMessageId: 'r1' })
    const u1 = new URL(f.urls[0])
    expect(u1.searchParams.get('route')).toBe('q')
    expect(u1.searchParams.get('numbers')).toBe('9876543210')
    expect(u1.searchParams.get('message')).toBe(msg.body)
    expect((f.inits[0].headers as Record<string, string>).authorization).toBe('K')

    await fast2smsSms({ key: 'K', route: 'dlt', senderId: 'ROOPAL', fetch: f }).send(msg)
    const u2 = new URL(f.urls[1])
    expect(u2.searchParams.get('route')).toBe('dlt')
    expect(u2.searchParams.get('sender_id')).toBe('ROOPAL')
    expect(u2.searchParams.get('message')).toBe('111111')
    expect(u2.searchParams.get('variables_values')).toBe('Test|5,000')
  })

  it('reads replies: refusals are clear, anything new is unclear', () => {
    expect(
      readSendReply({
        http: 200,
        json: { return: false, status_code: 412, message: 'Invalid Authentication' }
      }).ok
    ).toBe(false)
    const kind = (json: unknown, http = 200): string => {
      const r = readSendReply({ http, json })
      return r.ok ? 'ok' : r.kind
    }
    expect(
      kind({
        return: false,
        status_code: 412,
        message: 'Invalid Authentication, Check Authorization Key'
      })
    ).toBe('auth')
    expect(kind({ return: false, message: 'You do not have sufficient wallet balance' })).toBe(
      'balance'
    )
    expect(
      kind(
        {
          message: 'You need to complete one transaction of 100 INR or more before using API route.'
        },
        400
      )
    ).toBe('balance')
    expect(kind({ return: false, message: 'Invalid Numbers' })).toBe('bad_number')
    expect(kind({ return: false, message: 'Something else' })).toBe('rejected')
    expect(kind(null, 502)).toBe('unknown')
    expect(kind({ hello: 1 })).toBe('unknown')
    // An unclear reply keeps the provider's words, with long numbers hidden.
    expect(readSendReply({ http: 400, json: null, raw: '<p>Bad number 9876543210</p>' })).toEqual({
      ok: false,
      kind: 'unknown',
      reason: 'Unclear reply from Fast2SMS (400): Bad number …'
    })
  })

  it('a lost connection after sending is unclear; no internet at all is safe to retry', async () => {
    const broke = (async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
    }) as unknown as Fetch
    const offline = (async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
    }) as unknown as Fetch
    expect(await callProvider(broke, 'https://x', {})).toMatchObject({ kind: 'unknown' })
    expect(await callProvider(offline, 'https://x', {})).toMatchObject({ kind: 'network' })
  })

  it('reads delivery results, and keeps unknown words as no news', () => {
    expect(readStatus({ data: [{ status: 'delivered' }] })).toBe('delivered')
    expect(readStatus({ data: [{ status: 'read' }] })).toBe('read')
    expect(readStatus({ data: [{ status: 'failed' }] })).toBe('failed')
    expect(readStatus({ data: [{ status: 'UNDELIVERED' }] })).toBe('failed')
    expect(readStatus({ data: [{ status: 'accepted' }] })).toBeNull()
    expect(readStatus({ data: [{ status: 'something new' }] })).toBeNull()
  })

  it('WhatsApp refuses overdue reminders in the sender too', async () => {
    const f = fakeFetch({ status: true, request_id: 'w1' })
    const s = fast2smsWhatsapp({ key: 'K', phoneNumberId: '579519398574288', fetch: f })
    expect(await s.send({ ...msg, kind: 'overdue', channel: 'whatsapp' })).toMatchObject({
      ok: false
    })
    expect(f.urls).toEqual([])
    expect(await s.send({ ...msg, channel: 'whatsapp' })).toEqual({
      ok: true,
      providerMessageId: 'w1'
    })
    const u = new URL(f.urls[0])
    expect(u.searchParams.get('message_id')).toBe('111111')
    expect(u.searchParams.get('phone_number_id')).toBe('579519398574288')
  })
})

describe('Meta test number', () => {
  it('sends a template with values to +91 numbers', async () => {
    const f = fakeFetch({ messages: [{ id: 'wamid.1' }] })
    const s = metaWhatsapp({ token: 'T', phoneNumberId: '123456', language: 'en', fetch: f })
    expect(await s.send({ ...msg, channel: 'whatsapp', templateId: 'emi_due' })).toEqual({
      ok: true,
      providerMessageId: 'wamid.1'
    })
    const body = JSON.parse(String(f.inits[0].body))
    expect(body.to).toBe('+919876543210')
    expect(body.template.name).toBe('emi_due')
    expect(body.template.components[0].parameters).toEqual([
      { type: 'text', text: 'Test' },
      { type: 'text', text: '5,000' }
    ])
    await s.send({ ...msg, channel: 'whatsapp', templateId: 'hello_world' })
    expect(JSON.parse(String(f.inits[1].body)).template.components).toBeUndefined()
  })

  it('reads error codes', () => {
    const kind = (code: number): string => {
      const r = readMetaReply({ http: 400, json: { error: { code, message: 'x' } } })
      return r.ok ? 'ok' : r.kind
    }
    expect(kind(190)).toBe('auth')
    expect(kind(131042)).toBe('balance')
    expect(kind(130429)).toBe('network')
    expect(kind(131030)).toBe('bad_number')
    expect(kind(132001)).toBe('rejected')
    expect(kind(131000)).toBe('unknown')
    expect(kind(1)).toBe('unknown')
    expect(readMetaReply({ http: 500, json: null })).toMatchObject({ kind: 'unknown' })
  })
})
