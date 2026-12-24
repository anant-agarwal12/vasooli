import { tx, type Db } from '../db/connection'
import { getSetting, setSetting, audit } from '../db/settings'
import { getCompany } from '../db/company'
import { getReminderSettings, getTemplates, loadEngine, loadHistory } from '../db/reminders'
import { buildMessage } from './reminders'
import { cancelQueued } from './payments'
import { indiaDate, indiaMinutes } from '../../core/dates'
import { maskMobile } from '../../core/mobile'
import { planReminders, type Channel, type ReminderKind } from '../../core/reminders'
import { allowedOn } from '../../core/templates'
import type { Sender, SendResult } from '../senders/types'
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

/** Every check just before a send (M8, M9, M12). Returns why not, or null when the message may go. */
function blocked(
  deps: SchedulerDeps,
  m: Row,
  mode: SendMode
): { why: string; freeMarks: boolean } | null {
  const { db } = deps
  const now = deps.now()
  const mins = indiaMinutes(now)
  if (mins < WINDOW_START || mins >= WINDOW_END)
    return { why: 'Outside 8 am to 7 pm', freeMarks: true }
  if (m.forDate !== indiaDate(now)) return { why: 'Not sent on its day', freeMarks: true }
  if (!allowedOn(m.kind, m.channel))
    return { why: 'Overdue reminders never go by WhatsApp', freeMarks: false }
  if (m.agreementId !== null) {
    const a = db
      .prepare(
        `SELECT c.paused, a.needs_check AS needsCheck, a.status FROM agreements a JOIN customers c ON c.id = a.customer_id
         WHERE a.id = ?`
      )
      .get(m.agreementId) as { paused: number; needsCheck: number; status: string } | undefined
    if (!a || a.status !== 'active') return { why: 'Agreement is closed', freeMarks: true }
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
  if (mode === 'test') {
    const listed = db.prepare('SELECT 1 FROM test_numbers WHERE mobile = ?').get(m.mobile)
    if (!listed) return { why: 'Not on the test numbers list', freeMarks: false }
  }
  return null
}

const ORDER = `CASE kind WHEN 'due_today' THEN 0 WHEN 'overdue' THEN 1 WHEN 'upcoming' THEN 2 ELSE 3 END, id`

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

/** Sends queued messages one at a time. Every safety check runs again just before each send. */
export async function processQueue(deps: SchedulerDeps): Promise<void> {
  const { db } = deps
  const held = new Set<number>()
  for (;;) {
    if (pausedReason(db)) return
    const mode = getMode(db)
    const m = db
      .prepare(
        `SELECT id, agreement_id AS agreementId, kind, channel, mobile, body, variables, for_date AS forDate,
                installment_ids AS installmentIds
         FROM messages WHERE status = 'queued' AND id NOT IN (SELECT value FROM json_each(?))
         ORDER BY ${ORDER} LIMIT 1`
      )
      .get(JSON.stringify([...held])) as Row | undefined
    if (!m) return

    const stop = blocked(deps, m, mode)
    if (stop) {
      cancelQueued(db, m.id, stop.why, stop.freeMarks)
      continue
    }
    const sender = deps.getSender(mode, m.channel)
    if (!sender) {
      held.add(m.id) // stays queued with a warning on screen until a sender is set up or 7 pm
      continue
    }

    // Claim it. Saved before the provider is called, so a crash leaves it as "sending" (M10).
    const claimed = db
      .prepare(
        `UPDATE messages SET status = 'sending', attempts = attempts + 1, sender_id = ?,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND status = 'queued'`
      )
      .run(sender.simulated ? 'simulate' : sender.channel, m.id)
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
          variables: JSON.parse(m.variables) as Record<string, string>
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
    // The request never left the PC, so it is safe to try again later.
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
    }
  }
}

/** One run of the once-a-minute timer. */
export async function runTick(deps: SchedulerDeps): Promise<void> {
  const { db } = deps
  const now = deps.now()
  const today = indiaDate(now)
  cancelStale(deps)
  if (indiaMinutes(now) >= WINDOW_END) {
    cancelAtCutoff(deps)
    return
  }
  if (!gateOpen(db, now)) return
  if (getSetting(db, 'last_run_date') !== today) {
    planToday(deps)
    setSetting(db, 'last_run_date', today)
    setSetting(db, 'last_run_at', now.toISOString())
  }
  await processQueue(deps)
}

/** Messages held because the chosen channel has no sender set up yet in this mode. */
export function heldCount(deps: SchedulerDeps): number {
  const mode = getMode(deps.db)
  const rows = deps.db
    .prepare("SELECT DISTINCT channel FROM messages WHERE status = 'queued' AND for_date = ?")
    .all(indiaDate(deps.now())) as { channel: Channel }[]
  const missing = rows.filter((r) => !deps.getSender(mode, r.channel)).map((r) => r.channel)
  if (!missing.length) return 0
  const r = deps.db
    .prepare(
      `SELECT count(*) AS n FROM messages WHERE status = 'queued' AND for_date = ?
       AND channel IN (SELECT value FROM json_each(?))`
    )
    .get(indiaDate(deps.now()), JSON.stringify(missing)) as { n: number }
  return r.n
}
