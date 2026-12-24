import { formatDate } from './dates'
import { formatRupees } from './money'
import type { Channel, ReminderKind } from './reminders'

// Draft wording from REQUIREMENTS section 7. The client approves it, then the provider does.
export const DEFAULT_TEMPLATES: Record<ReminderKind, string> = {
  upcoming:
    'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due on {due_date}. Please ignore this if already paid. {company_name} {company_phone}',
  due_today:
    'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due today, {due_date}. Please ignore this if already paid. {company_name} {company_phone}',
  overdue:
    'Dear {customer_name}, Rs {overdue_amount} for {asset} has not been received as per our records. Please pay or call us on {company_phone}. {company_name} {grievance_contact}'
}

/** WhatsApp bans debt collection, so overdue reminders never go there (REQUIREMENTS section 9). */
export function allowedOn(kind: ReminderKind | 'test', channel: Channel): boolean {
  return !(kind === 'overdue' && channel === 'whatsapp')
}

export const KIND_LABEL: Record<ReminderKind, string> = {
  upcoming: 'Before the due date',
  due_today: 'On the due date',
  overdue: 'After the due date'
}

export type CompanyForMessages = {
  name: string
  phone: string
  grievanceName: string
  grievancePhone: string
  grievanceEmail: string
  grievanceAddress: string
}

export type MessageFacts = {
  customerName: string
  vehicleNo: string | null
  assetType: string
  dueDate: string
  amountPaise: number
}

export function grievanceContact(c: CompanyForMessages): string {
  const parts = [c.grievanceName, c.grievancePhone, c.grievanceEmail, c.grievanceAddress].filter(
    (p) => p.trim()
  )
  return parts.length ? `Grievance officer: ${parts.join(', ')}` : ''
}

export function variablesFor(
  kind: ReminderKind,
  f: MessageFacts,
  c: CompanyForMessages
): Record<string, string> {
  const amount = formatRupees(f.amountPaise)
  return {
    customer_name: f.customerName,
    emi_amount: amount,
    overdue_amount: kind === 'overdue' ? amount : '',
    asset: f.vehicleNo || f.assetType,
    due_date: formatDate(f.dueDate),
    company_name: c.name,
    company_phone: c.phone,
    grievance_contact: grievanceContact(c)
  }
}

/** Names of the {variables} in a template, in the order they appear. */
export function variableNames(body: string): string[] {
  return [...body.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1])
}

export function render(body: string, vars: Record<string, string>): string {
  return body
    .replace(/\{([a-z_]+)\}/g, (all, name: string) => (name in vars ? vars[name] : all))
    .replace(/[ \t]+/g, ' ')
    .trim()
}
