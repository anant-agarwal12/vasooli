import { describe, expect, it } from 'vitest'
import { addDays } from '../../src/core/dates'
import {
  markKey,
  messagesPerMonth,
  planReminders,
  recordPlan,
  sentKey,
  type EngineAgreement,
  type History,
  type PlannedReminder,
  type ReminderSettings
} from '../../src/core/reminders'

const settings = (extra: Partial<ReminderSettings> = {}): ReminderSettings => ({
  beforeDays: 5,
  beforeRepeat: 'once',
  onDueDate: true,
  afterEnabled: true,
  afterDays: [3, 7],
  channels: 'whatsapp',
  ...extra
})
const agreement = (extra: Partial<EngineAgreement> = {}): EngineAgreement => ({
  id: 1,
  paused: false,
  needsCheck: false,
  unpaid: [{ id: 10, dueDate: '2027-02-05', amountPaise: 500000 }],
  ...extra
})
const fresh = (): History => ({ marks: new Set(), sentToday: new Set() })

/** Runs the engine on each day the PC is on, as if every planned message was sent. */
function run(
  days: string[],
  s: ReminderSettings,
  a: EngineAgreement[] = [agreement()]
): Record<string, string> {
  const h = fresh()
  const seen: Record<string, string> = {}
  for (const day of days) {
    h.sentToday.clear()
    const plan = planReminders(day, a, s, h)
    recordPlan(h, plan)
    for (const p of plan) h.sentToday.add(sentKey(p.agreementId, p.channel))
    if (plan.length) seen[day] = plan.map(label).join(' + ')
  }
  return seen
}
const label = (p: PlannedReminder): string =>
  p.kind === 'overdue' ? `overdue ${p.marks.find((m) => m.strict)!.occurrence}` : p.kind

const everyDay = (from: string, to: string): string[] => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

describe('worked example: EMI due 5 Feb 2027, overdue days 3 and 7', () => {
  it('"5 days, once"', () => {
    expect(run(everyDay('2027-01-25', '2027-02-20'), settings())).toEqual({
      '2027-01-31': 'upcoming',
      '2027-02-05': 'due_today',
      '2027-02-08': 'overdue d3',
      '2027-02-12': 'overdue d7'
    })
  })

  it('"5 days, every day" (R1)', () => {
    expect(run(everyDay('2027-01-25', '2027-02-20'), settings({ beforeRepeat: 'daily' }))).toEqual({
      '2027-01-31': 'upcoming',
      '2027-02-01': 'upcoming',
      '2027-02-02': 'upcoming',
      '2027-02-03': 'upcoming',
      '2027-02-04': 'upcoming',
      '2027-02-05': 'due_today',
      '2027-02-08': 'overdue d3',
      '2027-02-12': 'overdue d7'
    })
  })

  it.each(['once', 'daily'] as const)(
    'PC off from 30 Jan, back on 3 Feb (%s): one upcoming that day (M4)',
    (mode) => {
      const days = ['2027-01-29', ...everyDay('2027-02-03', '2027-02-04')]
      const sent = run(days, settings({ beforeRepeat: mode }))
      expect(sent['2027-02-03']).toBe('upcoming')
      expect(sent['2027-02-04']).toBe(mode === 'daily' ? 'upcoming' : undefined)
    }
  )

  it.each(['once', 'daily'] as const)(
    'PC off from 30 Jan, back on 14 Feb (%s): only the day 7 overdue (M4)',
    (mode) => {
      expect(
        run(['2027-01-29', '2027-02-14', '2027-02-15'], settings({ beforeRepeat: mode }))
      ).toEqual({
        '2027-02-14': 'overdue d7'
      })
    }
  )

  it('due today is never sent late', () => {
    expect(run(['2027-02-06'], settings({ afterEnabled: false }))).toEqual({})
  })

  it('switched off after the due date, nothing goes after it (R3)', () => {
    expect(
      Object.keys(run(everyDay('2027-02-05', '2027-02-20'), settings({ afterEnabled: false })))
    ).toEqual(['2027-02-05'])
  })

  it('due date reminder can be switched off (R2)', () => {
    expect(run(['2027-02-05'], settings({ onDueDate: false }))).toEqual({})
  })
})

describe('engine rules', () => {
  it('leaves out paused customers and agreements that need checking (C7, S4)', () => {
    expect(planReminders('2027-02-05', [agreement({ paused: true })], settings(), fresh())).toEqual(
      []
    )
    expect(
      planReminders('2027-02-05', [agreement({ needsCheck: true })], settings(), fresh())
    ).toEqual([])
  })

  it('overdue always goes by SMS, whatever channel is chosen', () => {
    const [p] = planReminders(
      '2027-02-08',
      [agreement()],
      settings({ channels: 'whatsapp' }),
      fresh()
    )
    expect(p).toMatchObject({ kind: 'overdue', channel: 'sms' })
  })

  it('both channels give one message on each (R5)', () => {
    const plan = planReminders('2027-02-05', [agreement()], settings({ channels: 'both' }), fresh())
    expect(plan.map((p) => `${p.kind}/${p.channel}`).sort()).toEqual([
      'due_today/sms',
      'due_today/whatsapp'
    ])
  })

  it('five missed EMIs make one overdue message with the total (M7)', () => {
    const unpaid = [0, 1, 2, 3, 4].map((i) => ({
      id: 20 + i,
      dueDate: `2026-${String(8 + i).padStart(2, '0')}-05`,
      amountPaise: 500000
    }))
    const plan = planReminders('2027-01-20', [agreement({ unpaid })], settings(), fresh())
    expect(plan).toHaveLength(1)
    expect(plan[0]).toMatchObject({ kind: 'overdue', amountPaise: 2500000 })
    // A mark for every EMI it covers, including the earlier day it replaces
    expect(plan[0].marks.map(markKey)).toContain('20|overdue|d3|sms')
    expect(plan[0].marks.map(markKey)).toContain('24|overdue|d7|sms')
  })

  it('one message per agreement and channel: overdue beats upcoming (M6)', () => {
    const unpaid = [
      { id: 30, dueDate: '2027-01-05', amountPaise: 500000 },
      { id: 31, dueDate: '2027-02-05', amountPaise: 500000 }
    ]
    const plan = planReminders(
      '2027-02-01',
      [agreement({ unpaid })],
      settings({ channels: 'sms' }),
      fresh()
    )
    expect(plan).toHaveLength(1)
    expect(plan[0].kind).toBe('overdue')
  })

  it('overdue SMS and upcoming WhatsApp are different channels, so both go', () => {
    const unpaid = [
      { id: 30, dueDate: '2027-01-05', amountPaise: 500000 },
      { id: 31, dueDate: '2027-02-05', amountPaise: 500000 }
    ]
    const plan = planReminders('2027-02-01', [agreement({ unpaid })], settings(), fresh())
    expect(plan.map((p) => `${p.kind}/${p.channel}`).sort()).toEqual([
      'overdue/sms',
      'upcoming/whatsapp'
    ])
  })

  it('a second run the same day sends nothing new (M5)', () => {
    const h = fresh()
    const first = planReminders('2027-02-05', [agreement()], settings(), h)
    recordPlan(h, first)
    first.forEach((p) => h.sentToday.add(sentKey(p.agreementId, p.channel)))
    expect(planReminders('2027-02-05', [agreement()], settings(), h)).toEqual([])
  })

  it('a received EMI gets nothing, because it is not passed in', () => {
    expect(planReminders('2027-02-05', [agreement({ unpaid: [] })], settings(), fresh())).toEqual(
      []
    )
  })

  it('counts messages per customer each month', () => {
    expect(messagesPerMonth(settings({ beforeRepeat: 'daily' }))).toBe(6)
    expect(messagesPerMonth(settings())).toBe(2)
  })
})
