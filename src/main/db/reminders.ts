import type { Db } from './connection'
import type { ReminderSettingsData } from '../../shared/schemas'
import type { Channel, EngineAgreement, History, ReminderKind } from '../../core/reminders'
import { markKey, sentKey } from '../../core/reminders'

export function getReminderSettings(db: Db): ReminderSettingsData {
  const r = db
    .prepare(
      `SELECT before_days AS beforeDays, before_repeat AS beforeRepeat, on_due_date AS onDueDate,
              after_enabled AS afterEnabled, after_days AS afterDays, send_time AS sendTime, channels
       FROM reminder_settings WHERE company_id = 1`
    )
    .get() as Record<string, string | number>
  return {
    beforeDays: Number(r.beforeDays),
    beforeRepeat: r.beforeRepeat as 'once' | 'daily',
    onDueDate: !!r.onDueDate,
    afterEnabled: !!r.afterEnabled,
    afterDays: String(r.afterDays).split(',').filter(Boolean).map(Number),
    sendTime: String(r.sendTime),
    channels: r.channels as 'whatsapp' | 'sms' | 'both'
  }
}

export function saveReminderSettings(db: Db, s: ReminderSettingsData): void {
  db.prepare(
    `UPDATE reminder_settings SET before_days = ?, before_repeat = ?, on_due_date = ?, after_enabled = ?,
            after_days = ?, send_time = ?, channels = ? WHERE company_id = 1`
  ).run(
    s.beforeDays,
    s.beforeRepeat,
    s.onDueDate ? 1 : 0,
    s.afterEnabled ? 1 : 0,
    s.afterDays.join(','),
    s.sendTime,
    s.channels
  )
}

export type Template = {
  kind: ReminderKind
  channel: Channel
  body: string
  variableOrder: string
  providerTemplateId: string
  approved: number
}

export function getTemplates(db: Db): Template[] {
  return db
    .prepare(
      `SELECT kind, channel, body, variable_order AS variableOrder, provider_template_id AS providerTemplateId, approved
       FROM templates WHERE company_id = 1
       ORDER BY CASE kind WHEN 'upcoming' THEN 0 WHEN 'due_today' THEN 1 ELSE 2 END, channel DESC`
    )
    .all() as Template[]
}

export function getTemplate(db: Db, kind: ReminderKind, channel: Channel): Template | undefined {
  return getTemplates(db).find((t) => t.kind === kind && t.channel === channel)
}

export function saveTemplateBody(
  db: Db,
  kind: ReminderKind,
  channel: Channel,
  body: string,
  order: string,
  providerTemplateId = ''
): void {
  db.prepare(
    `UPDATE templates SET body = ?, variable_order = ?, provider_template_id = ?
     WHERE company_id = 1 AND kind = ? AND channel = ?`
  ).run(body, order, providerTemplateId, kind, channel)
}

/** Facts the message wording needs, for each agreement. */
export type AgreementFacts = {
  agreementId: number
  customerId: number
  customerName: string
  mobile: string
  vehicleNo: string | null
  assetType: string
}

/** Every active agreement with its EMIs that are not received or assumed paid. */
export function loadEngine(db: Db): {
  agreements: EngineAgreement[]
  facts: Map<number, AgreementFacts>
} {
  const rows = db
    .prepare(
      `SELECT a.id AS agreementId, c.id AS customerId, c.name AS customerName, c.mobile, a.vehicle_no AS vehicleNo,
              a.asset_type AS assetType, c.paused, a.needs_check AS needsCheck,
              i.id AS instId, i.due_date AS dueDate, i.amount_paise AS amountPaise
       FROM agreements a
       JOIN customers c ON c.id = a.customer_id
       LEFT JOIN installments i ON i.agreement_id = a.id
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.installment_id = i.id AND p.undone_at IS NULL)
       WHERE a.status = 'active'
       ORDER BY a.id, i.due_date`
    )
    .all() as (AgreementFacts & {
    paused: number
    needsCheck: number
    instId: number | null
    dueDate: string | null
    amountPaise: number | null
  })[]
  const agreements = new Map<number, EngineAgreement>()
  const facts = new Map<number, AgreementFacts>()
  for (const r of rows) {
    let a = agreements.get(r.agreementId)
    if (!a) {
      a = { id: r.agreementId, paused: !!r.paused, needsCheck: !!r.needsCheck, unpaid: [] }
      agreements.set(r.agreementId, a)
      facts.set(r.agreementId, {
        agreementId: r.agreementId,
        customerId: r.customerId,
        customerName: r.customerName,
        mobile: r.mobile,
        vehicleNo: r.vehicleNo,
        assetType: r.assetType
      })
    }
    if (r.instId !== null)
      a.unpaid.push({ id: r.instId, dueDate: r.dueDate!, amountPaise: r.amountPaise! })
  }
  return { agreements: [...agreements.values()], facts }
}

/** What has already been created, so nothing is planned twice (M5, M6). */
export function loadHistory(db: Db, today: string): History {
  const marks = new Set<string>()
  const rows = db
    .prepare(
      'SELECT installment_id AS installmentId, kind, occurrence, channel FROM reminder_marks'
    )
    .all() as {
    installmentId: number
    kind: 'upcoming' | 'due' | 'overdue'
    occurrence: string
    channel: Channel
  }[]
  for (const m of rows) marks.add(markKey(m))
  const sentToday = new Set<string>()
  const msgs = db
    .prepare(
      `SELECT DISTINCT agreement_id AS agreementId, channel FROM messages
       WHERE for_date = ? AND status <> 'cancelled' AND kind <> 'test' AND agreement_id IS NOT NULL`
    )
    .all(today) as { agreementId: number; channel: Channel }[]
  for (const m of msgs) sentToday.add(sentKey(m.agreementId, m.channel))
  return { marks, sentToday }
}
