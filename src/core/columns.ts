// Matching a sheet's columns to the app's fields (I2). Pure logic: no file reading here.
// Every business keeps its sheet its own way, so headers are matched first and then checked
// against the values under them; a column with an unknown header can still be found by its values.
import { parseDate } from './dates'
import { rupeesToPaise } from './money'
import { normalizeMobile } from './mobile'

export const FIELDS = [
  {
    key: 'name',
    label: 'Name',
    required: true,
    words: [
      'name',
      'customer',
      'customername',
      'borrower',
      'borrowername',
      'partyname',
      'hirer',
      'hirername',
      'clientname',
      'firstname',
      'fname',
      'fullname',
      'नाम',
      'ग्राहक',
      'ग्राहककानाम'
    ]
  },
  {
    key: 'surname',
    label: 'Surname',
    required: false,
    words: ['surname', 'lastname', 'lname', 'familyname']
  },
  {
    key: 'mobile',
    label: 'Mobile',
    required: true,
    words: [
      'mobile',
      'mobileno',
      'mobilenumber',
      'mob',
      'mobno',
      'phone',
      'phoneno',
      'contact',
      'contactno',
      'cell',
      'whatsapp',
      'whatsappno',
      'contactnumber',
      'mobile1',
      'phone1',
      'मोबाइल',
      'मोबाइलनंबर',
      'फोन'
    ]
  },
  {
    key: 'altMobile',
    label: 'Second mobile',
    required: false,
    words: ['secondmobile', 'altmobile', 'alternatemobile', 'mobile2', 'phone2', 'othermobile']
  },
  {
    key: 'assetType',
    label: 'Asset type',
    required: false,
    words: ['assettype', 'asset', 'vehicletype', 'type', 'product']
  },
  {
    key: 'vehicleNo',
    label: 'Vehicle number',
    required: false,
    words: [
      'vehiclenumber',
      'vehicleno',
      'vehicle',
      'regno',
      'registrationno',
      'registrationnumber',
      'vehicleregno',
      'regnumber',
      'वाहननंबर',
      'गाड़ीनंबर'
    ]
  },
  {
    key: 'emi',
    label: 'Monthly EMI',
    required: true,
    words: [
      'monthlyemi',
      'emi',
      'emiamount',
      'emiamt',
      'installment',
      'instalment',
      'installmentamount',
      'monthlyinstallment',
      'instalmentamount',
      'emirs',
      'किस्त',
      'किश्त',
      'ईएमआई'
    ]
  },
  {
    key: 'tenure',
    label: 'Tenure (months)',
    required: false,
    words: [
      'tenuremonths',
      'tenure',
      'period',
      'months',
      'noofemis',
      'noofinstallments',
      'totalemis',
      'अवधि'
    ]
  },
  {
    key: 'startDate',
    label: 'Start date',
    required: false,
    words: [
      'startdate',
      'start',
      'loandate',
      'agreementdate',
      'disbursaldate',
      'disbursementdate',
      'financedate',
      'शुरूकीतारीख',
      'तारीख',
      'date'
    ]
  },
  {
    key: 'firstEmiDate',
    label: 'First EMI date',
    required: false,
    words: ['firstemidate', 'firstduedate', 'firstemi', 'firstinstallmentdate', 'emistartdate']
  },
  {
    key: 'endDate',
    label: 'End date',
    required: false,
    words: ['enddate', 'end', 'maturitydate', 'closingdate', 'lastemidate']
  },
  {
    key: 'dueDate',
    label: 'Due date',
    required: false,
    words: ['duedate', 'dueday', 'emidate', 'emiduedate', 'emiday']
  },
  {
    key: 'emisPaid',
    label: 'EMIs paid',
    required: false,
    words: [
      'emispaid',
      'paidemis',
      'noofemispaid',
      'emipaid',
      'installmentspaid',
      'paidinstallments'
    ]
  },
  {
    key: 'paidUpTo',
    label: 'Paid up to',
    required: false,
    words: ['paidupto', 'paiduptodate', 'lastpaiddate', 'lastpaymentdate']
  },
  {
    key: 'overdueAmount',
    label: 'Overdue amount',
    required: false,
    words: ['overdueamount', 'overdue', 'overdueamt', 'arrears', 'arrearsamount']
  },
  {
    key: 'agreementNo',
    label: 'Agreement number',
    required: false,
    words: [
      'agreementnumber',
      'agreementno',
      'agreement',
      'loanno',
      'loannumber',
      'accountno',
      'accountnumber',
      'agrno',
      'contractno',
      'loanaccountno',
      'loanaccountnumber',
      'lan',
      'dealno',
      'dealnumber',
      'hpno',
      'fileno',
      'loanacno',
      'acno'
    ]
  },
  {
    key: 'principal',
    label: 'Principal',
    required: false,
    words: ['principal', 'loanamount', 'financeamount', 'amountfinanced', 'principalamount']
  },
  {
    key: 'address',
    label: 'Address',
    required: false,
    words: ['address', 'customeraddress', 'addr']
  }
] as const

export type FieldKey = (typeof FIELDS)[number]['key']
/** Field -> column index in the sheet, or null when the sheet does not have it. */
export type Mapping = Partial<Record<FieldKey, number | null>>

/** Columns of the blank sheet (I12), in order. */
export const BLANK_SHEET_COLUMNS = [
  'Name',
  'Mobile',
  'Asset type',
  'Vehicle number',
  'Monthly EMI',
  'Tenure (months)',
  'Start date',
  'End date',
  'Due date',
  'EMIs paid',
  'Agreement number',
  'Principal',
  'Address'
]

/** Lower case, letters and digits only. Keeps Hindi and other scripts, so their headers stay apart. */
const norm = (h: unknown): string =>
  String(h ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')

/** Same headers give the same signature, so a remembered match can be found again. */
export function signature(headers: unknown[]): string {
  const h = headers.map(norm)
  while (h.length && h[h.length - 1] === '') h.pop() // a stray cell to the right changes nothing
  return h.join('|')
}

// A wrong guess here could send a false overdue message, so these match only on the exact header.
// Headers like "Date of birth" or "Overdue days" start with a known word but mean something else.
const NOT_PARTIAL = /birth|dob|days$|age$/
// Due date, agreement number and asset type have no value check, so they match exactly too:
// "Due Amount", "Agreement Value" or "Asset Cost" must never be read as them.
const EXACT_ONLY = new Set<FieldKey>([
  'emisPaid',
  'paidUpTo',
  'overdueAmount',
  'dueDate',
  'agreementNo',
  'assetType'
])

export type Kind = 'mobile' | 'date' | 'amount' | 'count' | 'vehicle' | 'text'
export const KIND: Partial<Record<FieldKey, Kind>> = {
  name: 'text',
  surname: 'text',
  mobile: 'mobile',
  altMobile: 'mobile',
  startDate: 'date',
  firstEmiDate: 'date',
  endDate: 'date',
  paidUpTo: 'date',
  emi: 'amount',
  principal: 'amount',
  overdueAmount: 'amount',
  tenure: 'count',
  emisPaid: 'count',
  vehicleNo: 'vehicle'
}

const VEHICLE = /^[a-z]{2}\d{1,2}[a-z]{0,3}\d{3,4}$/

/** Does one cell look like this kind of value? Excel dates arrive as day numbers. */
export function looksLike(kind: Kind, v: unknown): boolean {
  if (v === null || v === undefined || String(v).trim() === '') return false
  const t = String(v).trim()
  switch (kind) {
    case 'mobile':
      return normalizeMobile(t.split(/[/,;|&]/)[0]).ok
    case 'date':
      return typeof v === 'number' ? v > 20000 && v < 80000 : parseDate(t) !== null
    case 'amount': {
      const p = rupeesToPaise(t.replace(/\/-$/, ''))
      return p !== null && p >= 10000 // at least ₹100
    }
    case 'count':
      return /^\d{1,3}(\s*(months?|m|emis?))?$/i.test(t)
    case 'vehicle':
      return VEHICLE.test(t.toLowerCase().replace(/[^a-z0-9]/g, ''))
    case 'text':
      return /\p{L}/u.test(t) && !/\d/.test(t) // names have no digits; IDs like C001 do
  }
}

/** Share of the filled cells in a column that look right. Null when the column is empty. */
export function fit(kind: Kind, rows: unknown[][], col: number): number | null {
  const vals = rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== '')
  if (!vals.length) return null
  return vals.filter((v) => looksLike(kind, v)).length / vals.length
}

export type Match = {
  mapping: Mapping
  /** Fields found by their values because the header was not known. Staff should check these. */
  guessed: FieldKey[]
}

/**
 * Best guess at the match. Exact header words win, then headers that start with a word; a
 * partial match is kept only if the values under it fit. Fields still missing are looked for
 * by their values. Each column is used once.
 */
export function matchSheet(headers: unknown[], rows: unknown[][] = []): Match {
  const cols = headers.map(norm)
  const sample = rows.filter((r) => r.length).slice(0, 30)
  const used = new Set<number>()
  const mapping: Mapping = {}
  const guessed: FieldKey[] = []
  const fits = (k: FieldKey, i: number): boolean => {
    const kind = KIND[k]
    if (!kind || !sample.length) return true
    const f = fit(kind, sample, i)
    return f === null || f >= 0.6
  }
  for (const pass of ['exact', 'start'] as const) {
    for (const f of FIELDS) {
      if (mapping[f.key] !== undefined) continue
      if (pass === 'start' && EXACT_ONLY.has(f.key)) continue
      for (const w of f.words) {
        const i = cols.findIndex(
          (c, idx) =>
            !used.has(idx) &&
            c !== '' &&
            (pass === 'exact'
              ? c === w
              : c.startsWith(w) && !NOT_PARTIAL.test(c) && fits(f.key, idx))
        )
        if (i >= 0) {
          mapping[f.key] = i
          used.add(i)
          break
        }
      }
    }
  }
  // Headers did not help: find the needed fields by what the column holds.
  if (sample.length) {
    const byValues: FieldKey[] = ['mobile', 'emi', 'vehicleNo']
    for (const k of byValues) {
      if (mapping[k] !== undefined) continue
      const kind = KIND[k] as Kind
      const best = headers
        .map((_, i) => ({ i, f: used.has(i) ? 0 : (fit(kind, sample, i) ?? 0) }))
        .filter((c) => c.f >= 0.8)
      if (best.length === 1) {
        mapping[k] = best[0].i
        used.add(best[0].i)
        guessed.push(k)
      }
    }
  }
  return { mapping, guessed }
}

export function autoMatch(headers: unknown[], rows: unknown[][] = []): Mapping {
  return matchSheet(headers, rows).mapping
}

/** Sheets often have a title above the header row. Pick the row in the first 10 that matches the most fields. */
export function findHeaderRow(rows: unknown[][]): number {
  return headerScore(rows).row
}

/** The likely header row and how many fields it matched, to compare sheets in one file. */
export function headerScore(rows: unknown[][]): { row: number; score: number } {
  let best = 0
  let bestScore = -1
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const score = Object.keys(autoMatch(rows[r] ?? [])).length
    if (score > bestScore) {
      best = r
      bestScore = score
    }
  }
  // No known words (a layout the app has not seen): take the first row that reads like headings,
  // three or more filled cells, none of them a mobile, date or amount, with data under it.
  if (bestScore < 2) {
    for (let r = 0; r < Math.min(10, rows.length - 1); r++) {
      const cells = (rows[r] ?? []).filter((c) => c !== null && String(c).trim() !== '')
      const next = (rows[r + 1] ?? []).filter((c) => c !== null && String(c).trim() !== '')
      if (
        cells.length >= 3 &&
        next.length >= 2 &&
        cells.every((c) => typeof c === 'string' && /\p{L}/u.test(c) && !looksLike('mobile', c))
      ) {
        if (r !== best) return { row: r, score: Math.max(0, bestScore) }
        break
      }
    }
  }
  return { row: best, score: Math.max(0, bestScore) }
}

const has = (m: Mapping, k: FieldKey): boolean => m[k] !== undefined && m[k] !== null

/** Fields still needed. A start date or a first EMI date will do. */
export function missingRequired(mapping: Mapping): string[] {
  const out: string[] = FIELDS.filter((f) => f.required && !has(mapping, f.key)).map((f) => f.label)
  if (!has(mapping, 'startDate') && !has(mapping, 'firstEmiDate'))
    out.push('Start date or First EMI date')
  return out
}
