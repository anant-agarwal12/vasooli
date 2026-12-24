import { z } from 'zod'
import {
  agreementSchema,
  assetTypesSchema,
  companySchema,
  customerSchema,
  reminderSettingsSchema,
  templateSchema,
  type ReminderSettingsData,
  type AssetType,
  type Company
} from './schemas'
import type {
  AgreementView,
  CustomerDetail,
  CustomerRow,
  ImportPreview,
  MonthRow,
  OldDue,
  PreviewDay,
  SchedulePreview,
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
  'import.preview': mapping,
  'import.confirm': mapping,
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
  'templates.save': templateSchema
}

export type SendMode = 'simulate' | 'test' | 'live'
export type AppInfo = { mode: SendMode; previousStart: string | null; today: string }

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
  'import.preview': ImportPreview
  'import.confirm': ImportPreview
  'import.saveRejected': boolean
  'import.blankSheet': boolean
  'oldDues.list': OldDue[]
  'oldDues.mark': void
  'month.list': { today: string; rows: MonthRow[] }
  'payments.tick': void
  'payments.undo': void
  'reminders.get': {
    settings: ReminderSettingsData
    templates: TemplateView[]
    activeCustomers: number
  }
  'reminders.save': void
  'reminders.preview': PreviewDay[]
  'templates.save': void
}

export type TemplateView = {
  kind: 'upcoming' | 'due_today' | 'overdue'
  channel: 'whatsapp' | 'sms'
  body: string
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
