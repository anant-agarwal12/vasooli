import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '../../src/main/db/connection'
import { insertCustomer } from '../../src/main/db/customers'
import { saveCompany } from '../../src/main/db/company'
import { setSetting, getSetting } from '../../src/main/db/settings'
import { getReminderSettings, saveReminderSettings } from '../../src/main/db/reminders'
import { createAgreement } from '../../src/main/services/agreements'
import { tickReceived, undoPayment } from '../../src/main/services/payments'
import {
  checkResults,
  heldCount,
  waiting,
  planToday,
  processQueue,
  recoverOnStart,
  replan,
  runTick,
  type SchedulerDeps
} from '../../src/main/services/scheduler'
import { simulateSender } from '../../src/main/senders/simulate'
import type { Sender, SendResult } from '../../src/main/senders/types'
import { agreementSchema, customerSchema } from '../../src/shared/schemas'

/** India time -> Date. '2027-02-05 14:00' is 08:30 UTC. */
const ist = (s: string): Date => new Date(`${s.replace(' ', 'T')}:00+05:30`)

let dir: string | null = null
afterEach(() => {
  vi.useRealTimers()
  const d = dir
  dir = null
  if (d) rmSync(d, { recursive: true, force: true })
})

function setup(path = ':memory:'): {
  db: Db
  clock: { t: Date }
  deps: (s?: Sender | null) => SchedulerDeps
} {
  const db = openDb(path)
  saveCompany(db, {
    name: 'Test Finance',
    phone: '98765 00000',
    address: '',
    grievanceName: '',
    grievancePhone: '',
    grievanceEmail: '',
    grievanceAddress: ''
  })
  const customerId = insertCustomer(
    db,
    customerSchema.parse({ name: 'Test Kumar', mobile: '9876543210' })
  )
  createAgreement(
    db,
    agreementSchema.parse({
      customerId,
      assetType: 'Car',
      vehicleNo: 'MH12AB1234',
      emiPaise: '5000',
      startDate: '2027-01-05',
      tenureMonths: '12'
    }),
    '2027-01-05'
  )
  const clock = { t: ist('2027-02-05 14:00') }
  const deps = (real: Sender | null = null): SchedulerDeps => ({
    db,
    now: () => clock.t,
    getSender: (mode, ch) => (mode === 'simulate' ? simulateSender(ch) : real)
  })
  return { db, clock, deps }
}

const messages = (db: Db): { id: number; kind: string; status: string; error: string | null }[] =>
  db.prepare('SELECT id, kind, status, error FROM messages ORDER BY id').all() as never
const marks = (db: Db): number =>
  (db.prepare('SELECT count(*) AS n FROM reminder_marks').get() as { n: number }).n
const instId = (db: Db, seq: number): number =>
  (db.prepare('SELECT id FROM installments WHERE seq = ?').get(seq) as { id: number }).id

function fakeSender(
  result: SendResult | (() => Promise<SendResult>)
): Sender & { calls: string[] } {
  const calls: string[] = []
  return {
    id: 'fake',
    channel: 'whatsapp',
    calls,
    send: async (m) => {
      calls.push(m.mobile)
      return typeof result === 'function' ? result() : result
    }
  }
}

describe('automatic sending', () => {
  it('M3: the PC comes on at 2 pm, after the 10 am time, and that day goes out', async () => {
    const { db, deps } = setup()
    await runTick(deps())
    expect(messages(db)).toEqual([{ id: 1, kind: 'due_today', status: 'simulated', error: null }])
    expect(getSetting(db, 'last_run_date')).toBe('2027-02-05')
  })

  it('waits for the chosen time', async () => {
    const { db, clock, deps } = setup()
    clock.t = ist('2027-02-05 09:59')
    await runTick(deps())
    expect(messages(db)).toEqual([])
    clock.t = ist('2027-02-05 10:00')
    await runTick(deps())
    expect(messages(db)).toHaveLength(1)
  })

  it('moving the time later in the day, then adding a customer: planned at the new time', async () => {
    const { db, clock, deps } = setup()
    db.prepare('UPDATE customers SET paused = 1').run()
    clock.t = ist('2027-02-05 13:00')
    await runTick(deps()) // today's run at 10:00 has happened (nothing to send)
    saveReminderSettings(db, { ...getReminderSettings(db), sendTime: '14:00' })
    replan(deps())
    db.prepare('UPDATE customers SET paused = 0').run()
    replan(deps())
    await runTick(deps())
    expect(messages(db)).toEqual([])
    clock.t = ist('2027-02-05 14:01')
    await runTick(deps())
    expect(messages(db).map((m) => m.status)).toEqual(['simulated'])
  })

  it('M5: restarting and planning again sends nothing extra', async () => {
    const { db, deps } = setup()
    await runTick(deps())
    setSetting(db, 'last_run_date', '') // as if the run had not been recorded
    await runTick(deps())
    expect(planToday(deps())).toBe(0)
    expect(messages(db)).toHaveLength(1)
  })

  it('M8: nothing at 7:59 am even with an early time, and 7 pm cancels what is queued', async () => {
    const { db, clock, deps } = setup()
    saveReminderSettings(db, { ...getReminderSettings(db), sendTime: '08:00' })
    clock.t = ist('2027-02-05 07:59')
    await runTick(deps())
    expect(messages(db)).toEqual([])

    clock.t = ist('2027-02-05 18:59')
    planToday(deps()) // queued, not yet sent
    clock.t = ist('2027-02-05 19:01')
    await runTick(deps())
    expect(messages(db)[0]).toMatchObject({ status: 'cancelled', error: 'Not sent before 7 pm' })
    expect(marks(db)).toBe(0)
  })

  it('M8: a message reaching the front of the queue after 7 pm is not sent', async () => {
    const { db, clock, deps } = setup()
    planToday(deps())
    clock.t = ist('2027-02-05 19:00')
    await processQueue(deps())
    expect(messages(db)[0].status).toBe('cancelled')
  })

  it('M9: a tick while messages are going out stops that message', async () => {
    const { db, deps } = setup()
    planToday(deps())
    tickReceived(db, instId(db, 1), '2027-02-05')
    await processQueue(deps())
    expect(messages(db)[0]).toMatchObject({ status: 'cancelled', error: 'EMI received' })
  })

  it('M9: the check just before sending catches a payment the cancel missed', async () => {
    const { db, deps } = setup()
    planToday(deps())
    db.prepare(
      "INSERT INTO payments (installment_id, amount_paise, received_on, source) VALUES (?, 500000, '2027-02-05', 'staff')"
    ).run(instId(db, 1))
    const s = fakeSender({ ok: true, providerMessageId: 'x' })
    setSetting(db, 'mode', 'live')
    await processQueue(deps(s))
    expect(s.calls).toEqual([])
    expect(messages(db)[0].status).toBe('cancelled')
  })

  it('M10: the app closing mid-send leaves "check needed", never resent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    dir = mkdtempSync(join(tmpdir(), 'emi-test-'))
    const path = join(dir, 'app.db')
    const { db, deps } = setup(path)
    setSetting(db, 'mode', 'live')
    const hang = fakeSender(() => new Promise<SendResult>(() => {}))
    planToday(deps(hang))
    void processQueue(deps(hang))
    await Promise.resolve()
    expect(messages(db)[0].status).toBe('sending')

    // "Restart": a fresh connection to the same file
    const again = openDb(path)
    const d2: SchedulerDeps = { ...deps(hang), db: again }
    recoverOnStart(d2)
    expect(messages(again)[0].status).toBe('check_needed')
    expect(planToday(d2)).toBe(0)
    await processQueue(d2)
    expect(hang.calls).toHaveLength(1)
    again.close()
    db.close()
  })
})

describe('the queue', () => {
  it('Test numbers mode sends only to numbers on the list (M12)', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'test')
    const s = fakeSender({ ok: true, providerMessageId: 'p1' })
    planToday(deps(s))
    await processQueue(deps(s))
    expect(s.calls).toEqual([])
    expect(messages(db)[0]).toMatchObject({
      status: 'cancelled',
      error: 'Not on the test numbers list'
    })
    // Kept marks: the same message is not planned again every minute
    expect(planToday(deps(s))).toBe(0)

    db.prepare("INSERT INTO test_numbers (name, mobile) VALUES ('Our phone', '919876543210')").run()
    db.prepare("UPDATE messages SET status = 'queued'").run()
    await processQueue(deps(s))
    expect(s.calls).toEqual(['919876543210'])
    expect(messages(db)[0].status).toBe('sent')
  })

  it('M11: a wrong key pauses all sending instead of failing every message', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'live')
    db.prepare("UPDATE reminder_settings SET channels = 'both'").run()
    const s = fakeSender({ ok: false, kind: 'auth', reason: 'Invalid key' })
    planToday(deps(s))
    await processQueue(deps(s))
    expect(s.calls).toHaveLength(1)
    expect(messages(db).map((m) => m.status)).toEqual(['failed', 'queued'])
    expect(getSetting(db, 'sending_paused')).toMatch(/key was refused/)
  })

  it('an unclear result becomes "check needed" and is not resent; a network error is retried', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'live')
    planToday(deps())
    await processQueue(deps(fakeSender({ ok: false, kind: 'network', reason: 'offline' })))
    expect(messages(db)[0].status).toBe('queued')
    const unclear = fakeSender({ ok: false, kind: 'unknown', reason: '???' })
    await processQueue(deps(unclear))
    await processQueue(deps(unclear))
    expect(unclear.calls).toHaveLength(1)
    expect(messages(db)[0].status).toBe('check_needed')
  })

  it('holds messages while no sender is set up for the mode', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'live')
    planToday(deps(null))
    await processQueue(deps(null))
    expect(messages(db)[0].status).toBe('queued')
    expect(heldCount(deps(null))).toBe(1)
  })

  it('queued messages from an earlier day are cancelled at start-up, never sent late', async () => {
    const { db, clock, deps } = setup()
    planToday(deps())
    clock.t = ist('2027-02-06 10:30')
    recoverOnStart(deps())
    expect(messages(db)[0]).toMatchObject({ status: 'cancelled', error: 'Not sent on its day' })
  })
})

describe('marks follow what really happened', () => {
  it('a tick stops an overdue message for an EMI that has no mark yet', () => {
    const { db, clock, deps } = setup()
    clock.t = ist('2027-03-06 10:30') // Feb EMI 29 days late (d7 passed), Mar EMI 1 day late (no day passed)
    planToday(deps())
    expect(messages(db)).toHaveLength(1)
    tickReceived(db, instId(db, 2), '2027-03-06') // the March EMI
    expect(messages(db)[0].status).toBe('cancelled')
    // Re-planning gives a new overdue SMS for what is still unpaid
    planToday(deps())
    const rows = db.prepare('SELECT body FROM messages WHERE status = ?').all('queued') as {
      body: string
    }[]
    expect(rows).toHaveLength(1)
    expect(rows[0].body).toMatch(/Rs 5,000 /)
  })

  it('a "once" upcoming reminder cancelled at 7 pm goes the next day', async () => {
    const { db, clock, deps } = setup()
    clock.t = ist('2027-01-31 18:50')
    planToday(deps())
    clock.t = ist('2027-01-31 19:05')
    await runTick(deps())
    clock.t = ist('2027-02-01 10:05')
    await runTick(deps())
    expect(messages(db).map((m) => `${m.kind} ${m.status}`)).toEqual([
      'upcoming cancelled',
      'upcoming simulated'
    ])
  })

  it("undoing a tick brings back today's reminder (P4)", async () => {
    const { db, clock, deps } = setup()
    clock.t = ist('2027-02-05 10:00')
    setSetting(db, 'mode', 'live') // no sender: messages wait in the queue
    await runTick(deps(null))
    const paymentId = tickReceived(db, instId(db, 1), '2027-02-05')
    undoPayment(db, paymentId, 'Wrong customer', clock.t)
    replan(deps(null))
    expect(messages(db).map((m) => m.status)).toEqual(['cancelled', 'queued'])
  })
})

describe('real sending rules', () => {
  const ok = (id: string): Sender & { calls: string[] } => {
    const calls: string[] = []
    return {
      id,
      channel: 'sms',
      calls,
      send: async (m) => (calls.push(m.channel), { ok: true, providerMessageId: `p${m.id}` })
    }
  }

  it('N6: WhatsApp clearly fails, one SMS follows; an unclear result gets no SMS', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'test')
    db.prepare("INSERT INTO test_numbers (name, mobile) VALUES ('Me', '919876543210')").run()
    const sms = ok('sms')
    const wa = fakeSender({ ok: false, kind: 'bad_number', reason: 'Not on WhatsApp' })
    const d: SchedulerDeps = { ...deps(), getSender: (_m, ch) => (ch === 'sms' ? sms : wa) }
    planToday(d)
    await processQueue(d)
    await processQueue(d)
    expect(sms.calls).toEqual(['sms'])
    expect(db.prepare('SELECT channel, status FROM messages ORDER BY id').all()).toEqual([
      { channel: 'whatsapp', status: 'failed' },
      { channel: 'sms', status: 'sent' }
    ])

    const { db: db2, deps: deps2 } = setup()
    setSetting(db2, 'mode', 'test')
    db2.prepare("INSERT INTO test_numbers (name, mobile) VALUES ('Me', '919876543210')").run()
    const sms2 = ok('sms')
    const unclear = fakeSender({ ok: false, kind: 'unknown', reason: '?' })
    const d2: SchedulerDeps = { ...deps2(), getSender: (_m, ch) => (ch === 'sms' ? sms2 : unclear) }
    planToday(d2)
    await processQueue(d2)
    expect(sms2.calls).toEqual([])
  })

  it('N5: past the WhatsApp daily limit the rest wait, with a count on screen', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'live')
    setSetting(db, 'sending_setup', JSON.stringify({ dailyLimit: 1 }))
    const other = insertCustomer(
      db,
      customerSchema.parse({ name: 'Other Kumar', mobile: '9876543211' })
    )
    createAgreement(
      db,
      agreementSchema.parse({
        customerId: other,
        assetType: 'Other',
        emiPaise: '3000',
        startDate: '2027-01-05',
        tenureMonths: '6'
      }),
      '2027-01-05'
    )
    const wa = fakeSender({ ok: true, providerMessageId: 'w' })
    const d = deps(wa)
    planToday(d)
    await processQueue(d)
    expect(wa.calls).toHaveLength(1)
    expect(waiting(d).overLimit).toBe(1)
  })

  it('N2: a test message goes only to a test number, and before the set time', async () => {
    const { db, clock, deps } = setup()
    clock.t = ist('2027-02-05 08:30') // reminders are set for 10:00
    setSetting(db, 'mode', 'live')
    const s = fakeSender({ ok: true, providerMessageId: 't' })
    const add = (mobile: string): void => {
      db.prepare(
        `INSERT INTO messages (agreement_id, kind, channel, recipient_name, mobile, body, status, for_date)
         VALUES (NULL, 'test', 'whatsapp', 'Me', ?, 'Test', 'queued', '2027-02-05')`
      ).run(mobile)
    }
    add('919999999999')
    await runTick(deps(s))
    expect(s.calls).toEqual([])
    expect(messages(db)[0]).toMatchObject({
      status: 'cancelled',
      error: 'Not on the test numbers list'
    })
    db.prepare("INSERT INTO test_numbers (name, mobile) VALUES ('Me', '919999999999')").run()
    add('919999999999')
    await runTick(deps(s))
    expect(s.calls).toEqual(['919999999999'])
    expect(messages(db).filter((m) => m.kind === 'due_today')).toEqual([]) // reminders still wait for 10:00
  })

  it('waits for a template ID instead of failing when the provider needs one', async () => {
    const { db, deps } = setup()
    setSetting(db, 'mode', 'live')
    const s = { ...fakeSender({ ok: true, providerMessageId: 'x' }), needsTemplate: true }
    planToday(deps(s))
    await processQueue(deps(s))
    expect(s.calls).toEqual([])
    expect(waiting(deps(s)).noTemplate).toBe(1)
    db.prepare("UPDATE templates SET provider_template_id = '42' WHERE kind = 'due_today'").run()
    await processQueue(deps(s))
    expect(s.calls).toHaveLength(1)
  })

  it('N4: asks for results after 1 and 10 minutes and shows delivered', async () => {
    const { db, clock, deps } = setup()
    setSetting(db, 'mode', 'live')
    let asked = 0
    const s: Sender = {
      id: 'fast2sms-whatsapp',
      channel: 'whatsapp',
      send: async () => ({ ok: true, providerMessageId: 'r1' }),
      fetchStatus: async () => (++asked === 1 ? null : 'delivered')
    }
    const d: SchedulerDeps = { ...deps(s), senderById: () => s }
    planToday(d)
    await processQueue(d)
    clock.t = ist('2027-02-05 14:00') // same minute: too soon
    await checkResults(d)
    expect(asked).toBe(0)
    clock.t = ist('2027-02-05 14:02')
    await checkResults(d)
    expect(messages(db)[0].status).toBe('sent')
    clock.t = ist('2027-02-05 14:12')
    await checkResults(d)
    expect(messages(db)[0].status).toBe('delivered')
  })
})

describe('review fixes', () => {
  it('a corrected mobile number stops the queued message to the old one', async () => {
    const { db, deps } = setup()
    planToday(deps())
    db.prepare("UPDATE customers SET mobile = '919876500000'").run()
    await processQueue(deps())
    expect(messages(db)[0]).toMatchObject({ status: 'cancelled', error: 'Mobile number changed' })
  })

  it('after a restore, today is not planned again', () => {
    const { db, deps } = setup()
    setSetting(db, 'no_plan_date', '2027-02-05')
    expect(planToday(deps())).toBe(0)
  })
})
