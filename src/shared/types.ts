import type { EmiStatus, PaymentSource } from '../core/status'

export type CustomerRow = {
  id: number
  name: string
  mobile: string
  vehicles: string | null
  agreements: number
  paused: number
}

export type Customer = {
  id: number
  name: string
  mobile: string
  altMobile: string | null
  address: string
  notes: string
  paused: number
}

export type InstallmentView = {
  id: number
  seq: number
  dueDate: string
  amountPaise: number
  status: EmiStatus
  paymentId: number | null
  paidSource: PaymentSource | null
  receivedOn: string | null
}

export type Agreement = {
  id: number
  customerId: number
  agreementNo: string | null
  assetType: string
  vehicleNo: string | null
  principalPaise: number | null
  emiPaise: number
  tenureMonths: number | null
  startDate: string
  endDate: string | null
  dueDay: number | null
  firstDueDate: string | null
  needsCheck: number
  checkReason: string | null
  duesChecked: number
  source: 'manual' | 'import'
}

export type PaymentEvent = {
  id: number
  installmentId: number
  seq: number
  dueDate: string
  amountPaise: number
  source: 'staff' | 'import' | 'assumed'
  receivedOn: string | null
  createdAt: string
  undoneAt: string | null
  undoReason: string | null
}

export type AgreementView = Agreement & { installments: InstallmentView[]; history: PaymentEvent[] }

export type CustomerDetail = {
  today: string
  customer: Customer
  agreements: AgreementView[]
  messages: MessageRow[]
}

export type SchedulePreview = {
  needsCheck: boolean
  reason: string | null
  count: number
  firstDueDate: string | null
  lastDueDate: string | null
  totalPaise: number
  dueBeforeToday: number
}

export type ImportRow = {
  /** Row number in the sheet, as Excel shows it. */
  row: number
  name: string
  status: 'new' | 'updated' | 'unchanged' | 'rejected'
  reasons: string[]
  changes: string[]
  differences: string[]
  firstDueDate: string | null
  lastDueDate: string | null
  paid: string
  overdueNow: number
  /** Reminders that would go out today because of this row. */
  remindersToday: number
}

export type ImportPreview = {
  counts: { new: number; updated: number; unchanged: number; rejected: number }
  rows: ImportRow[]
}

export type SheetInfo = {
  fileName: string
  sheetNames: string[]
  sheetName: string
  /** Row of the headings, as Excel numbers it. */
  headerRow: number
  headers: string[]
  sample: string[][]
  mapping: Partial<Record<string, number | null>>
  /** Fields found by their values, not their header: staff should check these. */
  guessed: string[]
  remembered: boolean
  /** saved: this layout was imported before. changed: other layouts were, not this one. */
  layout: 'saved' | 'new' | 'changed'
  /** An AI key is saved, so a new layout can be matched with AI. */
  aiKey: boolean
  rowCount: number
}

export type SavedLayout = { id: number; columns: string[]; fields: number; updatedAt: string }

export type OldDue = {
  agreementId: number
  customerId: number
  name: string
  mobile: string
  asset: string
  emiPaise: number
  assumedCount: number
  latestDue: string
}

export type PreviewItem = {
  agreementId: number
  customerId: number
  name: string
  kind: 'upcoming' | 'due_today' | 'overdue'
  channel: 'whatsapp' | 'sms'
  amountPaise: number
  body: string
}

export type PreviewDay = { date: string; items: PreviewItem[] }

export type MonthEmi = {
  installmentId: number
  dueDate: string
  amountPaise: number
  status: EmiStatus
  paymentId: number | null
  paidSource: PaymentSource | null
  receivedOn: string | null
}

export type MonthRow = {
  agreementId: number
  customerId: number
  name: string
  mobile: string
  asset: string
  paused: number
  emis: MonthEmi[]
}

export type MessageStatus =
  | 'queued'
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'cancelled'
  | 'simulated'
  | 'check_needed'

export type MessageRow = {
  id: number
  customerId: number | null
  name: string
  mobile: string
  kind: 'upcoming' | 'due_today' | 'overdue' | 'test'
  channel: 'whatsapp' | 'sms'
  senderId: string | null
  body: string
  status: MessageStatus
  error: string | null
  forDate: string
  createdAt: string
  sentAt: string | null
  attempts: number
}

export type TestNumber = { id: number; name: string; mobile: string }
