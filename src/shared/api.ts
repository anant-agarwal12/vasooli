import { z } from 'zod'
import {
  agreementSchema,
  assetTypesSchema,
  companySchema,
  customerSchema,
  mobile,
  reminderSettingsSchema,
  sendingSetupSchema,
  text,
  templateSchema,
  type ReminderSettingsData,
  type SendingSetup,
  type AssetType,
  type Company
} from './schemas'
import type {
  AgreementView,
  CustomerDetail,
  CustomerRow,
  ImportPreview,
  MessageRow,
  MonthRow,
  OldDue,
  TestNumber,
  PreviewDay,
  SchedulePreview,
  SavedLayout,
  SheetInfo
} from './types'

const id = z.object({ id: z.number().int().positive() })
const mapping = z.object({
  mapping: z.record(z.string(), z.number().int().min(0).max(500).nullable())
})

/**
 * Every call the window can make to the main process.
 * `inputs` holds the Zod check for each call's input; `ApiOutputs` holds what it returns.
 * The main process checks every input against `inputs` before running the call.
 */
export const inputs = {
  'app.info': z.void(),
  'company.get': z.void(),
  'company.save': companySchema,
  'assetTypes.get': z.void(),
  'assetTypes.save': assetTypesSchema,
  'customers.list': z.object({ q: z.string().max(100) }),
  'customers.get': id,
  'customers.save': customerSchema,
  'customers.pause': z.object({ id: z.number().int().positive(), paused: z.boolean() }),
  'agreements.preview': agreementSchema,
  'agreements.create': agreementSchema,
  'agreements.update': agreementSchema.extend({ id: z.number().int().positive() }),
  'import.choose': z.void(),
  'import.reread': z.object({
    sheet: z.string().max(200),
    headerRow: z.number().int().min(0).max(50) // 0: find it
  }),
  'import.aiMatch': z.void(),
  'import.preview': mapping,
  'import.confirm': mapping,
  'layouts.list': z.void(),
  'layouts.forget': id,
  'import.saveRejected': z.void(),
  'import.blankSheet': z.void(),
  'oldDues.list': z.void(),
  'oldDues.mark': z.object({
    agreementId: z.number().int().positive(),
    behind: z.number().int().min(0).max(600)
  }),
  'month.list': z.void(),
  'payments.tick': z.object({
    installmentId: z.number().int().positive(),
    receivedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date: choose a date')
      .optional()
  }),
  'payments.undo': z.object({
    paymentId: z.number().int().positive(),
    reason: z.string().trim().min(1, 'Reason: please say why this is being undone').max(300)
  }),
  'reminders.get': z.void(),
  'reminders.save': reminderSettingsSchema,
  'reminders.preview': reminderSettingsSchema,
  'templates.save': templateSchema,
  'templates.setLanguage': z.object({ language: z.enum(['en', 'hi']) }),
  'messages.list': z.object({
    date: z.string().max(10),
    status: z.string().max(20),
    q: z.string().max(100)
  }),
  'messages.retry': id,
  'messages.markSent': id,
  'sending.pause': z.object({ paused: z.boolean() }),
  'sending.now': z.void(),
  'mode.liveCount': z.void(),
  'mode.set': z.object({ mode: z.enum(['simulate', 'test', 'live']), confirm: z.string().max(20) }),
  'messages.export': z.object({
    date: z.string().max(10),
    status: z.string().max(20),
    q: z.string().max(100)
  }),
  'month.export': z.void(),
  'sending.getSetup': z.void(),
  'sending.saveSetup': sendingSetupSchema,
  'sending.saveKey': z.object({
    name: z.enum(['fast2sms', 'meta', 'anthropic', 'gemini']),
    value: z.string().trim().max(1000, 'Key: too long')
  }),
  'sending.test': z.object({
    channel: z.enum(['whatsapp', 'sms']),
    testNumberId: z.number().int()
  }),
  'backup.list': z.void(),
  'backup.now': z.void(),
  'backup.restore': z.object({ name: z.string().max(100) }),
  'testNumbers.list': z.void(),
  'testNumbers.add': z.object({
    name: text.min(1, 'Name: please fill this in'),
    mobile: mobile('Mobile')
  }),
  'testNumbers.remove': id
}

export type SendMode = 'simulate' | 'test' | 'live'
export type AppInfo = {
  mode: SendMode
  previousStart: string | null
  today: string
  /** Why sending is paused, or null. */
  paused: string | null
  lastRunAt: string | null
  sendTime: string
  /** Today's messages that cannot go yet, and why. */
  waiting: { notSetUp: number; noTemplate: number; overLimit: number }
  /** True until the company name is entered (first run). */
  needsSetup: boolean
  companyName: string
  today_counts: Record<string, number>
}

export type ApiOutputs = {
  'app.info': AppInfo
  'company.get': Company
  'company.save': void
  'assetTypes.get': AssetType[]
  'assetTypes.save': void
  'customers.list': CustomerRow[]
  'customers.get': CustomerDetail
  'customers.save': { id: number }
  'customers.pause': void
  'agreements.preview': SchedulePreview
  'agreements.create': { id: number }
  'agreements.update': void
  'import.choose': SheetInfo | null
  'import.reread': SheetInfo
  'import.aiMatch': { mapping: Partial<Record<string, number | null>>; fields: string[] }
  'import.preview': ImportPreview
  'import.confirm': ImportPreview
  'layouts.list': { layouts: SavedLayout[]; gemini: boolean; claude: boolean }
  'layouts.forget': void
  'import.saveRejected': boolean
  'import.blankSheet': boolean
  'oldDues.list': OldDue[]
  'oldDues.mark': void
  'month.list': { today: string; rows: MonthRow[] }
  'payments.tick': void
  'payments.undo': void
  'reminders.get': {
    settings: ReminderSettingsData
    language: 'en' | 'hi'
    templates: TemplateView[]
    activeCustomers: number
  }
  'reminders.save': void
  'reminders.preview': PreviewDay[]
  'templates.save': void
  'templates.setLanguage': void
  'messages.list': MessageRow[]
  'messages.retry': void
  'messages.markSent': void
  'sending.pause': void
  'sending.now': { sent: number; mode: SendMode }
  'mode.liveCount': { people: number }
  'mode.set': void
  'messages.export': boolean
  'month.export': boolean
  'sending.getSetup': { setup: SendingSetup; keys: { fast2sms: boolean; meta: boolean } }
  'sending.saveSetup': void
  'sending.saveKey': void
  'sending.test': void
  'backup.list': { name: string; size: number; modified: string }[]
  'backup.now': void
  'backup.restore': void
  'testNumbers.list': TestNumber[]
  'testNumbers.add': void
  'testNumbers.remove': void
}

export type TemplateView = {
  kind: 'upcoming' | 'due_today' | 'overdue'
  channel: 'whatsapp' | 'sms'
  body: string
  providerTemplateId: string
}

export type Method = keyof typeof inputs
export type ApiIn<M extends Method> = z.input<(typeof inputs)[M]>
export type ApiParsed<M extends Method> = z.output<(typeof inputs)[M]>
export type ApiOut<M extends Method> = ApiOutputs[M]
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** What the preload script puts on `window.api`. */
export type Bridge = {
  call(method: string, input: unknown): Promise<ApiResult<unknown>>
  onChanged(listener: () => void): () => void
}

export type { AgreementView }
