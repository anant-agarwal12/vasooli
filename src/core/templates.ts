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

export type MessageLanguage = 'en' | 'hi'

// The same three messages in Hindi. Chosen in Settings, Reminders; the provider approves each one.
export const DEFAULT_TEMPLATES_HI: Record<ReminderKind, string> = {
  upcoming:
    'प्रिय {customer_name}, {asset} की EMI ₹{emi_amount} की तारीख {due_date} है। भुगतान कर दिया हो तो कृपया इस संदेश को अनदेखा करें। {company_name} {company_phone}',
  due_today:
    'प्रिय {customer_name}, {asset} की EMI ₹{emi_amount} आज, {due_date} को देय है। भुगतान कर दिया हो तो कृपया इस संदेश को अनदेखा करें। {company_name} {company_phone}',
  overdue:
    'प्रिय {customer_name}, हमारे रिकॉर्ड के अनुसार {asset} के ₹{overdue_amount} अभी तक प्राप्त नहीं हुए हैं। कृपया भुगतान करें या {company_phone} पर कॉल करें। {company_name} {grievance_contact}'
}

export const defaultTemplates = (lang: MessageLanguage): Record<ReminderKind, string> =>
  lang === 'hi' ? DEFAULT_TEMPLATES_HI : DEFAULT_TEMPLATES

/** Wording with Hindi letters in it is Hindi, so the filled-in parts match it. */
export const languageOf = (body: string): MessageLanguage =>
  /[\u0900-\u097F]/.test(body) ? 'hi' : 'en'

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

export function grievanceContact(c: CompanyForMessages, lang: MessageLanguage = 'en'): string {
  const parts = [c.grievanceName, c.grievancePhone, c.grievanceEmail, c.grievanceAddress].filter(
    (p) => p.trim()
  )
  const label = lang === 'hi' ? 'शिकायत अधिकारी' : 'Grievance officer'
  return parts.length ? `${label}: ${parts.join(', ')}` : ''
}

export function variablesFor(
  kind: ReminderKind,
  f: MessageFacts,
  c: CompanyForMessages,
  lang: MessageLanguage = 'en'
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
    grievance_contact: grievanceContact(c, lang)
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
