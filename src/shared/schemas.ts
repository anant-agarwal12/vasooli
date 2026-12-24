/* eslint-disable @typescript-eslint/explicit-function-return-type -- Zod infers exact schema types; writing them out loses which keys are optional */
import { z } from 'zod'
import { normalizeMobile } from '../core/mobile'
import { parseDate } from '../core/dates'
import { rupeesToPaise } from '../core/money'
import { dueDayFrom } from '../core/schedule'

// Checks shared by forms, Excel import and the bridge. Messages use plain words for office staff.

const fail = (ctx: z.RefinementCtx, message: string): never => {
  ctx.addIssue({ code: 'custom', message })
  return z.NEVER
}

export const text = z.string().trim().max(500)
export const optionalText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((v) => v || null)

export const mobile = (label: string) =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const r = normalizeMobile(v)
    return r.ok ? r.value : fail(ctx, `${label}: ${r.error}`)
  })

export const optionalMobile = (label: string) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === '') return null
      const r = normalizeMobile(v)
      return r.ok ? r.value : fail(ctx, `${label}: ${r.error}`)
    })

export const date = (label: string) =>
  z
    .string()
    .transform((v, ctx) => parseDate(v) ?? fail(ctx, `${label}: enter a date like 05/01/2027`))

export const optionalDate = (label: string) =>
  z
    .string()
    .optional()
    .nullable()
    .transform((v, ctx) =>
      !v || !v.trim() ? null : (parseDate(v) ?? fail(ctx, `${label}: enter a date like 05/01/2027`))
    )

export const rupees = (label: string) =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const p = rupeesToPaise(v)
    return p && p > 0 ? p : fail(ctx, `${label}: enter an amount in rupees, like 5000`)
  })

export const optionalRupees = (label: string) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === '') return null
      return rupeesToPaise(v) ?? fail(ctx, `${label}: enter an amount in rupees, like 5000`)
    })

export const optionalWhole = (label: string, max: number) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === '') return null
      const n = Number(String(v).trim())
      return Number.isInteger(n) && n >= 0 && n <= max
        ? n
        : fail(ctx, `${label}: enter a whole number from 0 to ${max}`)
    })

export const vehicleNo = optionalText.transform((v) =>
  v ? v.toUpperCase().replace(/[\s-]/g, '') : null
)

export const companySchema = z.object({
  name: text.min(1, 'Company name: please fill this in'),
  phone: text,
  address: text,
  grievanceName: text,
  grievancePhone: text,
  grievanceEmail: text,
  grievanceAddress: text
})

export const customerSchema = z.object({
  id: z.number().int().positive().optional(),
  name: text.min(1, 'Name: please fill this in'),
  mobile: mobile('Mobile'),
  altMobile: optionalMobile('Second mobile'),
  address: text.default(''),
  notes: text.default('')
})

export const agreementSchema = z.object({
  customerId: z.number().int().positive(),
  assetType: text.min(1, 'Asset type: please choose one'),
  vehicleNo,
  emiPaise: rupees('Monthly EMI'),
  startDate: date('Start date'),
  endDate: optionalDate('End date'),
  tenureMonths: optionalWhole('Tenure', 600),
  dueDay: z
    .union([z.string(), z.number()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v === undefined || v === null || String(v).trim() === '') return null
      return dueDayFrom(v) ?? fail(ctx, 'Due date: enter a day like 10, or a date')
    }),
  agreementNo: optionalText,
  principalPaise: optionalRupees('Loan amount'),
  /** EMIs already paid before the app, for old agreements. Null means "all that fell due". */
  paidCount: optionalWhole('EMIs already paid', 600)
})

export const assetTypesSchema = z
  .array(z.object({ name: text.min(1), vehicle: z.boolean() }))
  .min(1, 'Keep at least one asset type')

export type CompanyInput = z.input<typeof companySchema>
export type Company = z.output<typeof companySchema>
export type CustomerInput = z.input<typeof customerSchema>
export type AgreementInput = z.input<typeof agreementSchema>
export type AgreementData = z.output<typeof agreementSchema>
export type AssetType = z.output<typeof assetTypesSchema>[number]

/** Reminders may start from 8:00 am; the last start is 6:30 pm so they finish before 7 pm (R4). */
export const isSendTime = (t: string): boolean =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(t) && t >= '08:00' && t <= '18:30'

export const reminderSettingsSchema = z
  .object({
    beforeDays: z.coerce
      .number()
      .int()
      .min(1, 'Days before: 1 to 15')
      .max(15, 'Days before: 1 to 15'),
    beforeRepeat: z.enum(['once', 'daily']),
    onDueDate: z.boolean(),
    afterEnabled: z.boolean(),
    afterDays: z.union([z.string(), z.array(z.number())]).transform((v, ctx) => {
      const list = (
        Array.isArray(v)
          ? v
          : v
              .split(/[\s,]+/)
              .filter(Boolean)
              .map(Number)
      ).sort((a, b) => a - b)
      if (list.some((n) => !Number.isInteger(n) || n < 1 || n > 90)) {
        return fail(ctx, 'Days after: whole numbers from 1 to 90, like 3, 7')
      }
      return [...new Set(list)]
    }),
    sendTime: z.string().refine(isSendTime, 'Time: choose between 8:00 am and 6:30 pm'),
    channels: z.enum(['whatsapp', 'sms', 'both'])
  })
  .refine(
    (s) => !s.afterEnabled || s.afterDays.length > 0,
    'Days after: enter at least one day, like 3, 7'
  )

export type ReminderSettingsInput = z.input<typeof reminderSettingsSchema>
export type ReminderSettingsData = z.output<typeof reminderSettingsSchema>

export const templateSchema = z.object({
  kind: z.enum(['upcoming', 'due_today', 'overdue']),
  channel: z.enum(['whatsapp', 'sms']),
  body: text.min(10, 'Message: too short').max(900, 'Message: too long'),
  /** The template's ID or name at the provider, once it is approved there. */
  providerTemplateId: z
    .string()
    .trim()
    .max(100)
    .refine((s) => /^[\w.-]*$/.test(s), 'Template ID: letters, digits and _ only')
    .default('')
})

/** Who sends each channel (N1). Keys are kept apart, in Windows' own encryption. */
export const sendingSetupSchema = z.object({
  smsSenderId: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (s) => s === '' || /^[A-Z]{3,6}$/.test(s),
      'SMS sender name: 3 to 6 letters, like ROOPAL'
    ),
  whatsappProvider: z.enum(['none', 'fast2sms', 'meta']),
  whatsappPhoneNumberId: z
    .string()
    .trim()
    .refine((s) => s === '' || /^\d{6,20}$/.test(s), 'WhatsApp phone number ID: digits only'),
  whatsappLanguage: z.string().trim().max(10).default('en'),
  dailyLimit: z.coerce
    .number()
    .int('Daily WhatsApp limit: a whole number')
    .min(1, 'Daily WhatsApp limit: at least 1')
    .max(100000)
})
export type SendingSetup = z.output<typeof sendingSetupSchema>
export const DEFAULT_SETUP: SendingSetup = {
  smsSenderId: '',
  whatsappProvider: 'none',
  whatsappPhoneNumberId: '',
  whatsappLanguage: 'en',
  dailyLimit: 250
}
