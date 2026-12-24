import { daysBetween } from './dates'

// Decides who gets which reminder today. Pure logic: callers pass in today, the data and what was sent.

export type Channel = 'whatsapp' | 'sms'
export type ReminderKind = 'upcoming' | 'due_today' | 'overdue'
export type MarkKind = 'upcoming' | 'due' | 'overdue'

export type ReminderSettings = {
  beforeDays: number
  beforeRepeat: 'once' | 'daily'
  onDueDate: boolean
  afterEnabled: boolean
  afterDays: number[]
  /** For upcoming and due-today reminders. Overdue always goes by SMS. */
  channels: 'whatsapp' | 'sms' | 'both'
}

/** Only EMIs that are not received (or assumed paid) need to be passed in. */
export type EngineInstallment = { id: number; dueDate: string; amountPaise: number }

export type EngineAgreement = {
  id: number
  paused: boolean
  needsCheck: boolean
  unpaid: EngineInstallment[]
}

export type Mark = { installmentId: number; kind: MarkKind; occurrence: string; channel: Channel }

export type History = {
  /** markKey() of every reminder already created. */
  marks: Set<string>
  /** `${agreementId}|${channel}` for messages already created today. */
  sentToday: Set<string>
}

export type PlannedReminder = {
  agreementId: number
  kind: ReminderKind
  channel: Channel
  /** The EMIs this message is about. Checked again just before sending. */
  installmentIds: number[]
  /** Due date of the EMI for upcoming and due-today reminders; the oldest overdue EMI otherwise. */
  dueDate: string
  /** The EMI amount, or the overdue total. */
  amountPaise: number
  /**
   * Marks to save with the message, in the same transaction. `strict` marks are the ones that make
   * this message new; if one already exists the message is a duplicate and must not be created.
   * The rest record earlier overdue days this message replaces.
   */
  marks: (Mark & { strict: boolean })[]
}

export const markKey = (m: Mark): string =>
  `${m.installmentId}|${m.kind}|${m.occurrence}|${m.channel}`
export const sentKey = (agreementId: number, channel: Channel): string =>
  `${agreementId}|${channel}`

const PRIORITY: Record<ReminderKind, number> = { overdue: 0, due_today: 1, upcoming: 2 }

export function planReminders(
  today: string,
  agreements: EngineAgreement[],
  settings: ReminderSettings,
  history: History
): PlannedReminder[] {
  const out: PlannedReminder[] = []
  const channels: Channel[] =
    settings.channels === 'both' ? ['whatsapp', 'sms'] : [settings.channels]
  const afterDays = [...new Set(settings.afterDays)].filter((n) => n > 0).sort((a, b) => a - b)

  for (const a of agreements) {
    if (a.paused || a.needsCheck) continue
    const candidates: PlannedReminder[] = []
    const overdue: { inst: EngineInstallment; d: number }[] = []

    for (const inst of [...a.unpaid].sort((x, y) => (x.dueDate < y.dueDate ? -1 : 1))) {
      const d = daysBetween(inst.dueDate, today) // days since the due date
      if (d >= -settings.beforeDays && d <= -1) {
        const occurrence = settings.beforeRepeat === 'once' ? 'once' : today
        for (const ch of channels) {
          const m: Mark = { installmentId: inst.id, kind: 'upcoming', occurrence, channel: ch }
          if (history.marks.has(markKey(m))) continue
          candidates.push(single(a.id, 'upcoming', ch, inst, m))
        }
      } else if (d === 0 && settings.onDueDate) {
        for (const ch of channels) {
          const m: Mark = { installmentId: inst.id, kind: 'due', occurrence: 'due', channel: ch }
          if (history.marks.has(markKey(m))) continue
          candidates.push(single(a.id, 'due_today', ch, inst, m))
        }
      } else if (d > 0) {
        overdue.push({ inst, d })
      }
    }

    // All overdue EMIs of an agreement go in one SMS with the total (M7).
    if (settings.afterEnabled && afterDays.length && overdue.length) {
      const marks: PlannedReminder['marks'] = []
      let triggered = false
      for (const { inst, d } of overdue) {
        const passed = afterDays.filter((n) => n <= d)
        if (!passed.length) continue
        const latest = passed[passed.length - 1]
        for (const n of passed) {
          const m: Mark = {
            installmentId: inst.id,
            kind: 'overdue',
            occurrence: `d${n}`,
            channel: 'sms'
          }
          const isNew = n === latest && !history.marks.has(markKey(m))
          if (isNew) triggered = true
          marks.push({ ...m, strict: isNew })
        }
      }
      if (triggered) {
        candidates.push({
          agreementId: a.id,
          kind: 'overdue',
          channel: 'sms',
          installmentIds: overdue.map((o) => o.inst.id),
          dueDate: overdue[0].inst.dueDate,
          amountPaise: overdue.reduce((sum, o) => sum + o.inst.amountPaise, 0),
          marks
        })
      }
    }

    // One message for each agreement and channel each day. Overdue wins, then due today, then upcoming (M6).
    const best = new Map<Channel, PlannedReminder>()
    for (const c of candidates) {
      if (history.sentToday.has(sentKey(a.id, c.channel))) continue
      const cur = best.get(c.channel)
      if (!cur || PRIORITY[c.kind] < PRIORITY[cur.kind]) best.set(c.channel, c)
    }
    out.push(...best.values())
  }
  return out
}

function single(
  agreementId: number,
  kind: ReminderKind,
  channel: Channel,
  inst: EngineInstallment,
  mark: Mark
): PlannedReminder {
  return {
    agreementId,
    kind,
    channel,
    installmentIds: [inst.id],
    dueDate: inst.dueDate,
    amountPaise: inst.amountPaise,
    marks: [{ ...mark, strict: true }]
  }
}

/** Adds what a plan would record, so the next day can be planned as if it had been sent. */
export function recordPlan(history: History, plan: PlannedReminder[]): void {
  for (const p of plan) for (const m of p.marks) history.marks.add(markKey(m))
}

/** Rough number of messages each customer gets in a month with these settings (shown on the settings screen). */
export function messagesPerMonth(s: ReminderSettings): number {
  const perChannel = (s.beforeRepeat === 'once' ? 1 : s.beforeDays) + (s.onDueDate ? 1 : 0)
  return perChannel * (s.channels === 'both' ? 2 : 1)
}
