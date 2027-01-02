import { tx, type Db } from '../db/connection'
import { getSetting, setSetting, audit } from '../db/settings'
import { getCompany } from '../db/company'
import {
  getReminderSettings,
  getTemplate,
  getTemplates,
  loadEngine,
  loadHistory
} from '../db/reminders'
import { getSendingSetup } from '../db/sendingSetup'
import { buildMessage } from './reminders'
import { cancelQueued } from './payments'
import { indiaDate, indiaMinutes } from '../../core/dates'
import { maskMobile } from '../../core/mobile'
import { planReminders, type Channel, type ReminderKind } from '../../core/reminders'
import { allowedOn, render, variableNames } from '../../core/templates'
import type { DeliveryStatus, Sender, SendResult } from '../senders/types'
import type { SendMode } from '../../shared/api'

// The timer and the queue. No Electron here, so it can run under a fake clock in tests.

export const WINDOW_START = 8 * 60 // 8:00 am India time
export const WINDOW_END = 19 * 60 // 7:00 pm India time
const SEND_TIMEOUT_MS = 30_000

export type SchedulerDeps = {
  db: Db
  now: () => Date
  /** Simulate mode must get the simulate sender; null means this channel is not set up. */
  getSender: (mode: SendMode, channel: Channel) => Sender | null
  /** The sender a message went through, to ask for its result. */
  senderById?: (id: string) => Sender | null
  log?: (line: string) => void
}

export const getMode = (db: Db): SendMode =>
  (getSetting(db, 'mode') as SendMode | null) ?? 'simulate'
export const pausedReason = (db: Db): string | null => getSetting(db, 'sending_paused') || null

function minutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** Planning and sending happen only between the chosen time and 7 pm (M1, M3, M8). */
export function gateOpen(db: Db, now: Date): boolean {
  const m = indiaMinutes(now)
  return m >= minutes(getReminderSettings(db).sendTime) && m >= WINDOW_START && m < WINDOW_END
}

/** On start-up: a message that was being sent when the app closed may have gone out (M10). */
export function recoverOnStart(deps: SchedulerDeps): void {
  const { db } = deps
  const r = db
    .prepare(
      `UPDATE messages SET status = 'check_needed', error = 'The app closed while this was being sent. Check before sending again.',
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE status = 'sending'`
    )
    .run()
  if (r.changes) deps.log?.(`[queue] ${r.changes} message(s) need checking after a restart`)
  cancelStale(deps)
}

/** Queued messages from an earlier day are never sent late (M4). The engine decides afresh. */
function cancelStale(deps: SchedulerDeps): void {
  const today = indiaDate(deps.now())
  const stale = deps.db
    .prepare("SELECT id FROM messages WHERE status = 'queued' AND for_date < ?")
    .all(today) as { id: number }[]
  for (const m of stale) cancelQueued(deps.db, m.id, 'Not sent on its day', true)
}

/** At 7 pm whatever is still queued is cancelled; the engine decides afresh the next day. */
function cancelAtCutoff(deps: SchedulerDeps): void {
  const ids = deps.db.prepare("SELECT id FROM messages WHERE status = 'queued'").all() as {
    id: number
  }[]
  for (const m of ids) cancelQueued(deps.db, m.id, 'Not sent before 7 pm', true)
  if (ids.length) deps.log?.(`[queue] ${ids.length} message(s) cancelled at 7 pm`)
}

/**
 * Creates today's messages. Each message and its reminder marks go in one transaction, and the
 * unique index on the marks is what stops duplicates (M5). Safe to run again: it adds only what is new.
 */
export function planToday(deps: SchedulerDeps): number {
  const { db } = deps
  const today = indiaDate(deps.now())
  // After a restore the log may be missing today's sends, so today is not planned again.
  if (getSetting(db, 'no_plan_date') === today) return 0
  const settings = getReminderSettings(db)
  const { agreements, facts } = loadEngine(db)
  const plan = planReminders(today, agreements, settings, loadHistory(db, today))
  const company = getCompany(db)
  const templates = getTemplates(db)
  const insertMessage = db.prepare(
    `INSERT INTO messages (agreement_id, kind, channel, recipient_name, mobile, body, variables, status, for_date, installment_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`
  )
  const strictMark = db.prepare(
    'INSERT INTO reminder_marks (installment_id, kind, occurrence, channel, message_id) VALUES (?, ?, ?, ?, ?)'
  )
  const looseMark = db.prepare(
    'INSERT OR IGNORE INTO reminder_marks (installment_id, kind, occurrence, channel, message_id) VALUES (?, ?, ?, ?, ?)'
  )
  let created = 0
  for (const p of plan) {
    if (!allowedOn(p.kind, p.channel)) continue
    const f = facts.get(p.agreementId)!
    const built = buildMessage(p, f, company, templates)
    if (!built) continue
    try {
      tx(db, () => {
        const id = Number(
          insertMessage.run(
            p.agreementId,
            p.kind,
            p.channel,
            f.customerName,
            f.mobile,
            built.body,
            JSON.stringify(built.variables),
            today,
            JSON.stringify(p.installmentIds)
          ).lastInsertRowid
        )
        for (const m of p.marks) {
          ;(m.strict ? strictMark : looseMark).run(
            m.installmentId,
            m.kind,
            m.occurrence,
            m.channel,
            id
          )
        }
      })
      created++
    } catch (e) {
      // A strict mark already exists: this reminder was already created. Skip it, keep going.
      if (!String((e as Error).message).includes('UNIQUE')) throw e
    }
  }
  if (created) deps.log?.(`[plan] ${created} reminder(s) queued for ${today}`)
  return created
}

/** Re-plan after an import, a settings change, a new customer or an undo, if today's run has started. */
export function replan(deps: SchedulerDeps): void {
  const today = indiaDate(deps.now())
  if (getSetting(deps.db, 'last_run_date') !== today) return // the timer plans when the time comes
  if (gateOpen(deps.db, deps.now())) planToday(deps)
  // The time was moved later, or it is after 7 pm: run again when the gate next opens today.
  else setSetting(deps.db, 'last_run_date', '')
}

type Row = {
  id: number
  agreementId: number | null
  kind: ReminderKind | 'test'
  channel: Channel
  mobile: string
  body: string
  variables: string
  forDate: string
  installmentIds: string
}

const SELECT_ROW = `SELECT id, agreement_id AS agreementId, kind, channel, mobile, body, variables,
  for_date AS forDate, installment_ids AS installmentIds FROM messages`

/** Every check just before a send (M8, M9, M12). Returns why not, or null when the message may go. */
function blocked(
  deps: SchedulerDeps,
  m: Row,
  mode: SendMode,
  anyTime = false
): { why: string; freeMarks: boolean } | null {
  const { db } = deps
  const now = deps.now()
  const mins = indiaMinutes(now)
  // Simulate sends nothing, so Send now may run it after hours. Real messages never (M1).
  const simulatedNow = anyTime && mode === 'simulate'
  if (!simulatedNow && (mins < WINDOW_START || mins >= WINDOW_END))
    return { why: 'Outside 8 am to 7 pm', freeMarks: true }
  if (m.forDate !== indiaDate(now)) return { why: 'Not sent on its day', freeMarks: true }
  if (!allowedOn(m.kind, m.channel))
    return { why: 'Overdue reminders never go by WhatsApp', freeMarks: false }
  if (m.agreementId !== null) {
    const a = db
      .prepare(
        `SELECT c.paused, c.mobile, a.needs_check AS needsCheck, a.status FROM agreements a JOIN customers c ON c.id = a.customer_id
         WHERE a.id = ?`
      )
      .get(m.agreementId) as
      { paused: number; mobile: string; needsCheck: number; status: string } | undefined
    if (!a || a.status !== 'active') return { why: 'Agreement is closed', freeMarks: true }
    // The number was corrected after this was queued: never send to the old one.
    if (a.mobile !== m.mobile) return { why: 'Mobile number changed', freeMarks: true }
    if (a.paused) return { why: 'Reminders are paused for this customer', freeMarks: true }
    if (a.needsCheck) return { why: 'Agreement needs checking', freeMarks: true }
    const paid = db
      .prepare(
        `SELECT count(*) AS n FROM payments
         WHERE undone_at IS NULL AND installment_id IN (SELECT value FROM json_each(?))`
      )
      .get(m.installmentIds) as { n: number }
    if (paid.n > 0) return { why: 'EMI received', freeMarks: true }
  }
  // Test messages go only to the test list, in every mode (N2).
  if (mode === 'test' || m.kind === 'test') {
    const listed = db.prepare('SELECT 1 FROM test_numbers WHERE mobile = ?').get(m.mobile)
    if (!listed) return { why: 'Not on the test numbers list', freeMarks: false }
  }
  return null
}

const ORDER = `CASE kind WHEN 'test' THEN 0 WHEN 'due_today' THEN 1 WHEN 'overdue' THEN 2 ELSE 3 END, id`

function withTimeout(p: Promise<SendResult>): Promise<SendResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<SendResult>((resolve) => {
    timer = setTimeout(
      () => resolve({ ok: false, kind: 'unknown', reason: 'No answer from the provider in time' }),
      SEND_TIMEOUT_MS
    )
  })
  return Promise.race([p, late]).finally(() => clearTimeout(timer))
}

/** The provider template and its values, in the order the template's {words} appear. */
function templateFor(db: Db, m: Row): { templateId: string; values: string[] } {
  const t = getTemplate(db, m.kind === 'test' ? 'upcoming' : m.kind, m.channel)
  const vars = JSON.parse(m.variables) as Record<string, string>
  return {
    templateId: t?.providerTemplateId ?? '',
    values: variableNames(t?.body ?? '').map((n) => vars[n] ?? '')
  }
}

/** People who got a real WhatsApp message today. */
function whatsappPeopleToday(db: Db, today: string): Set<string> {
  const rows = db
    .prepare(
      `SELECT DISTINCT mobile FROM messages WHERE channel = 'whatsapp' AND for_date = ?
       AND sender_id IS NOT NULL AND sender_id <> 'simulate'
       AND status IN ('sending','sent','delivered','read','failed','check_needed')`
    )
    .all(today) as { mobile: string }[]
  return new Set(rows.map((r) => r.mobile))
}

/** Why a queued message has to wait, or null. Shown on screen as a warning. */
function mustWait(deps: SchedulerDeps, m: Row, sender: Sender | null): string | null {
  if (!sender) return 'not set up'
  if (sender.needsTemplate && !templateFor(deps.db, m).templateId) return 'no template ID'
  if (m.channel === 'whatsapp' && !sender.simulated && m.kind !== 'test') {
    const people = whatsappPeopleToday(deps.db, m.forDate)
    if (!people.has(m.mobile) && people.size >= getSendingSetup(deps.db).dailyLimit) return 'limit'
  }
  return null
}

/** Sends queued messages one at a time. Every safety check runs again just before each send. */
export async function processQueue(
  deps: SchedulerDeps,
  onlyTests = false,
  anyTime = false
): Promise<void> {
  const { db } = deps
  const held = new Set<number>()
  for (;;) {
    if (pausedReason(db)) return
    const mode = getMode(db)
    const m = db
      .prepare(
        `${SELECT_ROW} WHERE status = 'queued' AND id NOT IN (SELECT value FROM json_each(?))
         AND (? = 0 OR kind = 'test') ORDER BY ${ORDER} LIMIT 1`
      )
      .get(JSON.stringify([...held]), onlyTests ? 1 : 0) as Row | undefined
    if (!m) return

    const stop = blocked(deps, m, mode, anyTime)
    if (stop) {
      cancelQueued(db, m.id, stop.why, stop.freeMarks)
      continue
    }
    const sender = deps.getSender(mode, m.channel)
    if (!sender || mustWait(deps, m, sender)) {
      held.add(m.id) // stays queued with a warning on screen until it is set up, or 7 pm
      continue
    }

    // Claim it. Saved before the provider is called, so a crash leaves it as "sending" (M10).
    const claimed = db
      .prepare(
        `UPDATE messages SET status = 'sending', attempts = attempts + 1, sender_id = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND status = 'queued'`
      )
      .run(sender.id, m.id)
    if (claimed.changes !== 1) continue

    let result: SendResult
    try {
      result = await withTimeout(
        sender.send({
          id: m.id,
          kind: m.kind,
          channel: m.channel,
          mobile: m.mobile,
          body: m.body,
          ...templateFor(db, m)
        })
      )
    } catch (e) {
      result = { ok: false, kind: 'unknown', reason: (e as Error).message }
    }
    finish(deps, m, result, !!sender.simulated)
    if (!result.ok && ['auth', 'balance', 'network'].includes(result.kind)) return
  }
}

function finish(deps: SchedulerDeps, m: Row, r: SendResult, simulated: boolean): void {
  const { db } = deps
  const set = db.prepare(
    `UPDATE messages SET status = ?, error = ?, provider_message_id = coalesce(?, provider_message_id),
            sent_at = coalesce(?, sent_at), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  )
  const who = maskMobile(m.mobile)
  if (r.ok) {
    set.run(
      simulated ? 'simulated' : 'sent',
      null,
      r.providerMessageId,
      deps.now().toISOString(),
      m.id
    )
    deps.log?.(
      `[send] #${m.id} ${m.kind} ${m.channel} to ${who}: ${simulated ? 'simulated' : 'sent'}`
    )
    return
  }
  deps.log?.(`[send] #${m.id} ${m.channel} to ${who}: ${r.kind} (${r.reason})`)
  if (r.kind === 'network') {
    // The request never reached the provider, or it said to try later: safe to try again.
    set.run('queued', `Will try again: ${r.reason}`, null, null, m.id)
  } else if (r.kind === 'unknown') {
    // The provider may have accepted it. Never resend by itself.
    set.run('check_needed', r.reason, null, null, m.id)
  } else {
    set.run('failed', r.reason, null, null, m.id)
    if (r.kind === 'auth' || r.kind === 'balance') {
      const why =
        r.kind === 'auth' ? 'The provider key was refused' : 'The provider balance is empty'
      setSetting(db, 'sending_paused', `${why}. Fix it in Settings, then press Resume sending.`)
      audit(db, 'sending_paused', r.kind)
    } else if (m.channel === 'whatsapp') {
      smsBackup(deps, m.id)
    }
  }
}

/**
 * WhatsApp clearly failed, for example the number has no WhatsApp: send the same reminder by
 * SMS once (N6). Never for an unclear result, and only when SMS is set up.
 */
export function smsBackup(deps: SchedulerDeps, whatsappMessageId: number): boolean {
  const { db } = deps
  const m = db.prepare(`${SELECT_ROW} WHERE id = ?`).get(whatsappMessageId) as Row | undefined
  if (!m || m.channel !== 'whatsapp' || (m.kind !== 'upcoming' && m.kind !== 'due_today'))
    return false
  if (m.forDate !== indiaDate(deps.now())) return false // never late
  if (getReminderSettings(db).channels === 'both') return false // SMS went anyway
  const mode = getMode(db)
  if (mode === 'simulate' || !deps.getSender(mode, 'sms')) return false
  const t = getTemplate(db, m.kind, 'sms')
  if (!t) return false
  const already = db
    .prepare(
      `SELECT 1 FROM messages WHERE channel = 'sms' AND kind = ? AND for_date = ? AND mobile = ?
       AND agreement_id IS ? AND installment_ids = ?`
    )
    .get(m.kind, m.forDate, m.mobile, m.agreementId, m.installmentIds)
  if (already) return false
  const vars = JSON.parse(m.variables) as Record<string, string>
  tx(db, () => {
    const name = (
      db.prepare('SELECT recipient_name AS n FROM messages WHERE id = ?').get(m.id) as { n: string }
    ).n
    const id = Number(
      db
        .prepare(
          `INSERT INTO messages (agreement_id, kind, channel, recipient_name, mobile, body, variables, status,
                                 for_date, installment_ids, error)
           VALUES (?, ?, 'sms', ?, ?, ?, ?, 'queued', ?, ?, 'SMS backup: WhatsApp failed')`
        )
        .run(
          m.agreementId,
          m.kind,
          name,
          m.mobile,
          render(t.body, vars),
          m.variables,
          m.forDate,
          m.installmentIds
        ).lastInsertRowid
    )
    db.prepare(
      `INSERT OR IGNORE INTO reminder_marks (installment_id, kind, occurrence, channel, message_id)
       SELECT installment_id, kind, occurrence, 'sms', ? FROM reminder_marks WHERE message_id = ?`
    ).run(id, m.id)
  })
  deps.log?.(`[send] #${m.id} WhatsApp failed: SMS backup queued`)
  return true
}

/** When to ask for a result: 1 minute, 10 minutes and 1 hour after sending, then next morning (N4). */
function statusDue(sentAt: string, checks: number, now: Date): boolean {
  const age = (now.getTime() - new Date(sentAt).getTime()) / 60000
  if (checks === 0) return age >= 1
  if (checks === 1) return age >= 10
  if (checks === 2) return age >= 60
  if (checks === 3) {
    return indiaDate(now) > indiaDate(new Date(sentAt)) && indiaMinutes(now) >= WINDOW_START
  }
  return false
}

/** Asks the provider how sent messages did, and updates the log. */
export async function checkResults(deps: SchedulerDeps): Promise<void> {
  if (!deps.senderById) return
  const { db } = deps
  const rows = db
    .prepare(
      `SELECT id, channel, sender_id AS senderId, provider_message_id AS pid, sent_at AS sentAt,
              status_checks AS checks, status
       FROM messages WHERE status IN ('sent', 'delivered') AND provider_message_id IS NOT NULL
       AND sent_at IS NOT NULL AND status_checks < 4 AND sender_id <> 'simulate'`
    )
    .all() as {
    id: number
    channel: Channel
    senderId: string
    pid: string
    sentAt: string
    checks: number
    status: string
  }[]
  const rank: Record<string, number> = { sent: 0, delivered: 1, read: 2 }
  for (const r of rows) {
    const now = deps.now()
    if (!statusDue(r.sentAt, r.checks, now)) continue
    const sender = deps.senderById(r.senderId)
    let got: DeliveryStatus | null
    try {
      got = sender?.fetchStatus ? await sender.fetchStatus(r.pid) : null
    } catch {
      got = null
    }
    db.prepare('UPDATE messages SET status_checks = status_checks + 1 WHERE id = ?').run(r.id)
    if (!got || got === r.status) continue
    if (got === 'failed') {
      db.prepare(
        `UPDATE messages SET status = 'failed', error = 'The provider reports it was not delivered',
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      ).run(r.id)
      if (r.channel === 'whatsapp') smsBackup(deps, r.id)
    } else if (rank[got] > (rank[r.status] ?? 0)) {
      db.prepare(
        "UPDATE messages SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?"
      ).run(got, r.id)
    }
  }
}

/** One run of the once-a-minute timer. */
export async function runTick(deps: SchedulerDeps): Promise<void> {
  const { db } = deps
  const now = deps.now()
  const today = indiaDate(now)
  cancelStale(deps)
  await checkResults(deps)
  if (indiaMinutes(now) >= WINDOW_END) {
    cancelAtCutoff(deps)
    return
  }
  if (!gateOpen(db, now)) {
    // Test messages from Settings go between 8 am and 7 pm without waiting for the set time.
    if (indiaMinutes(now) >= WINDOW_START) await processQueue(deps, true)
    return
  }
  if (getSetting(db, 'last_run_date') !== today) {
    planToday(deps)
    setSetting(db, 'last_run_date', today)
    setSetting(db, 'last_run_at', now.toISOString())
  }
  await processQueue(deps)
}

/**
 * Staff pressed Send now: plan today's reminders and send them without waiting for the set
 * time. Real messages still go only between 8 am and 7 pm; Simulate may run at any hour.
 * Every check before a send still runs. Returns how many went (or were simulated).
 */
export async function sendNow(deps: SchedulerDeps): Promise<number> {
  const { db } = deps
  const now = deps.now()
  const today = indiaDate(now)
  const mins = indiaMinutes(now)
  const mode = getMode(db)
  const open = mins >= WINDOW_START && mins < WINDOW_END
  if (!open && mode !== 'simulate') {
    throw new Error(
      'Real messages go only between 8 am and 7 pm India time. In Simulate mode you can try it now.'
    )
  }
  const paused = pausedReason(db)
  if (paused) throw new Error(`Sending is paused: ${paused}`)
  planToday(deps)
  setSetting(db, 'last_run_date', today)
  setSetting(db, 'last_run_at', now.toISOString())
  const done = (): number =>
    (
      db
        .prepare(
          `SELECT count(*) AS n FROM messages WHERE for_date = ? AND status NOT IN ('queued', 'cancelled')`
        )
        .get(today) as { n: number }
    ).n
  const before = done()
  await processQueue(deps, false, !open)
  return done() - before
}

export type Waiting = { notSetUp: number; noTemplate: number; overLimit: number }

/** Today's queued messages that cannot go yet, and why. Shown as warnings. */
export function waiting(deps: SchedulerDeps): Waiting {
  const mode = getMode(deps.db)
  const w: Waiting = { notSetUp: 0, noTemplate: 0, overLimit: 0 }
  const rows = deps.db
    .prepare(`${SELECT_ROW} WHERE status = 'queued' AND for_date = ?`)
    .all(indiaDate(deps.now())) as Row[]
  const senders = new Map<Channel, Sender | null>()
  for (const m of rows) {
    if (!senders.has(m.channel)) senders.set(m.channel, deps.getSender(mode, m.channel))
    const why = mustWait(deps, m, senders.get(m.channel) ?? null)
    if (why === 'not set up') w.notSetUp++
    else if (why === 'no template ID') w.noTemplate++
    else if (why === 'limit') w.overLimit++
  }
  return w
}

/** Messages held because the chosen channel has no sender set up yet in this mode. */
export function heldCount(deps: SchedulerDeps): number {
  return waiting(deps).notSetUp
}
