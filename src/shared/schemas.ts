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
