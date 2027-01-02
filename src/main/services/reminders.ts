import type { Db } from '../db/connection'
import { getCompany } from '../db/company'
import {
  getTemplates,
  loadEngine,
  loadHistory,
  type AgreementFacts,
  type Template
} from '../db/reminders'
import { addDays } from '../../core/dates'
import {
  planReminders,
  recordPlan,
  sentKey,
  type PlannedReminder,
  type ReminderSettings
} from '../../core/reminders'
import { languageOf, render, variablesFor, type CompanyForMessages } from '../../core/templates'
import type { PreviewDay } from '../../shared/types'

export type BuiltMessage = { body: string; variables: Record<string, string> }

export function buildMessage(
  p: PlannedReminder,
  f: AgreementFacts,
  company: CompanyForMessages,
  templates: Template[]
): BuiltMessage | null {
  const t = templates.find((x) => x.kind === p.kind && x.channel === p.channel)
  if (!t) return null
  const variables = variablesFor(
    p.kind,
    {
      customerName: f.customerName,
      vehicleNo: f.vehicleNo,
      assetType: f.assetType,
      dueDate: p.dueDate,
      amountPaise: p.amountPaise
    },
    company,
    languageOf(t.body)
  )
  return { body: render(t.body, variables), variables }
}

/** Who would get what over the next 7 days with these settings (R6). Nothing is saved. */
export function previewWeek(db: Db, settings: ReminderSettings, today: string): PreviewDay[] {
  const { agreements, facts } = loadEngine(db)
  const history = loadHistory(db, today)
  const company = getCompany(db)
  const templates = getTemplates(db)
  const days: PreviewDay[] = []
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i)
    if (i > 0) history.sentToday = new Set()
    const plan = planReminders(day, agreements, settings, history)
    recordPlan(history, plan)
    plan.forEach((p) => history.sentToday.add(sentKey(p.agreementId, p.channel)))
    days.push({
      date: day,
      items: plan.map((p) => {
        const f = facts.get(p.agreementId)!
        return {
          agreementId: p.agreementId,
          customerId: f.customerId,
          name: f.customerName,
          kind: p.kind,
          channel: p.channel,
          amountPaise: p.amountPaise,
          body: buildMessage(p, f, company, templates)?.body ?? ''
        }
      })
    })
  }
  return days
}

/** How many reminders today's plan would send for one agreement, used by the import preview (I3). */
export function remindersTodayFor(
  agreement: Parameters<typeof planReminders>[1][number],
  settings: ReminderSettings,
  today: string
): number {
  return planReminders(today, [agreement], settings, { marks: new Set(), sentToday: new Set() })
    .length
}
