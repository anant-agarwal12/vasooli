// Matching a new sheet layout with AI. Pure: builds what is sent and checks what comes back.
// Only the column headings and the shape of a few values leave the PC, never a real name,
// mobile or amount: "Ramesh Kumar" goes as "Aaaaaa Aaaaa" and "98765 43210" as "99999 99999".
import { z } from 'zod'
import { FIELDS, KIND, fit, looksLike, type FieldKey, type Mapping } from './columns'

/** Letters become A or a, other scripts x, digits 9. Punctuation and length stay. */
export function maskValue(v: unknown): string {
  return String(v ?? '')
    .trim()
    .slice(0, 24)
    .replace(/[\p{L}\p{M}\p{N}]/gu, (c) =>
      /\p{N}/u.test(c) ? '9' : /\p{Lu}/u.test(c) ? 'A' : /\p{Ll}/u.test(c) ? 'a' : 'x'
    )
}

const HINTS: Partial<Record<FieldKey, string>> = {
  name: "customer's name (or first name when the surname is a separate column)",
  mobile: "customer's main mobile number",
  altMobile: 'a second mobile number',
  assetType: 'kind of asset financed, such as car, bike, tractor',
  vehicleNo: 'vehicle registration number',
  emi: 'monthly EMI or installment amount in rupees',
  tenure: 'number of months or EMIs in total',
  startDate: 'loan, agreement or disbursal date',
  firstEmiDate: 'date the first EMI is due',
  endDate: 'last EMI or maturity date',
  dueDate: 'day of the month the EMI is due, or the EMI due date',
  emisPaid: 'how many EMIs the customer has already PAID (not remaining, not pending)',
  paidUpTo: 'date up to which EMIs are paid',
  overdueAmount: 'rupees overdue right now (not days overdue, not penalty)',
  agreementNo: 'unique ID of the loan: agreement, loan, account, contract, file or asset ID number',
  principal: 'loan or finance amount',
  address: "customer's address"
}

const KINDS = ['mobile', 'date', 'amount', 'count', 'vehicle', 'text'] as const

export type ColumnShape = {
  column: number
  heading: string
  filled: string
  looksLike: string[]
  examples: string[]
}

/** What one column looks like, without its values. */
export function describeColumns(headers: string[], rows: unknown[][]): ColumnShape[] {
  const sample = rows.filter((r) => r.length).slice(0, 30)
  return headers.map((h, i) => {
    const vals = sample.map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== '')
    return {
      column: i,
      heading: h,
      filled: sample.length ? `${Math.round((vals.length / sample.length) * 100)}%` : '0%',
      looksLike: KINDS.filter((k) => (fit(k, sample, i) ?? 0) >= 0.8),
      examples: [...new Set(vals.slice(0, 3).map(maskValue))]
    }
  })
}

/** A heading row that holds a mobile or a vehicle number is really a data row. */
export function headingsLookLikeData(headers: string[]): boolean {
  return headers.some((h) => looksLike('mobile', h) || looksLike('vehicle', h))
}

export const SYSTEM = `You match the columns of an Excel sheet from a small Indian vehicle and asset finance office to the fields of an EMI reminder app.
You see each column's heading and the shape of a few values (A/a are letters, x other-script letters, 9 digits). Headings may be in English, Hindi or Hinglish, abbreviated or misspelt.
Rules:
- Match a column only when you are confident. Leave a field out when no column fits. A wrong match is worse than none.
- Each column at most once, each field at most once.
- Never match remaining, pending or balance EMIs, overdue days, bounce counts or penalties to emisPaid, paidUpTo or overdueAmount. A wrong match there sends a false overdue message to a customer who has paid.
- agreementNo is the unique ID of each loan. If there is no loan or agreement number, an asset ID or file number may be used.
- If the name is split into first name and surname, match name to the first name and surname to the surname.`

export function userPrompt(headers: string[], rows: unknown[][]): string {
  const fields = FIELDS.map((f) => ({
    field: f.key,
    label: f.label,
    meaning: HINTS[f.key] ?? f.label,
    needed: f.required
  }))
  return `App fields:\n${JSON.stringify(fields)}\n\nSheet columns:\n${JSON.stringify(
    describeColumns(headers, rows)
  )}\n\nMatch the sheet columns to the app fields.`
}

/** The JSON shape the answer must have. Plain JSON Schema, no limits the API does not take. */
export const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          field: { type: 'string', enum: FIELDS.map((f) => f.key) },
          column: { type: 'integer' }
        },
        required: ['field', 'column'],
        additionalProperties: false
      }
    }
  },
  required: ['matches'],
  additionalProperties: false
}

const answer = z.object({
  matches: z.array(z.object({ field: z.string(), column: z.number().int() }))
})

/**
 * Turns the answer into a mapping. Bad entries are dropped, not trusted: unknown fields,
 * columns that do not exist, a column or field used twice, and columns whose values do not fit
 * the field (a mobile column must hold mobiles).
 */
export function readAnswer(
  json: unknown,
  headers: string[],
  rows: unknown[][]
): { mapping: Mapping; fields: FieldKey[] } {
  const parsed = answer.safeParse(json)
  if (!parsed.success) throw new Error('The AI answer was not usable. Please try again.')
  const known = new Set<string>(FIELDS.map((f) => f.key))
  const sample = rows.filter((r) => r.length).slice(0, 30)
  const mapping: Mapping = {}
  const used = new Set<number>()
  for (const { field, column } of parsed.data.matches) {
    if (!known.has(field) || column < 0 || column >= headers.length) continue
    const key = field as FieldKey
    if (mapping[key] !== undefined || used.has(column)) continue
    const kind = KIND[key]
    // Overdue amounts are often 0, which is not an amount; its heading is checked by staff instead.
    if (kind && key !== 'overdueAmount') {
      const f = fit(kind, sample, column)
      if (f !== null && f < 0.6) continue
    }
    mapping[key] = column
    used.add(column)
  }
  return { mapping, fields: Object.keys(mapping) as FieldKey[] }
}
