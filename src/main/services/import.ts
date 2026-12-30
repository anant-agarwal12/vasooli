import * as XLSX from 'xlsx'
import { tx, type Db } from '../db/connection'
import { getAssetTypes, audit } from '../db/settings'
import { insertCustomer } from '../db/customers'
import { addAgreement, scheduleFor } from './agreements'
import { remindersTodayFor } from './reminders'
import { getReminderSettings } from '../db/reminders'
import {
  BLANK_SHEET_COLUMNS,
  FIELDS,
  headerScore,
  signature,
  type FieldKey,
  type Mapping
} from '../../core/columns'
import { fromExcelSerial, monthDate, parseDate, parts } from '../../core/dates'
import { paidFromSheet, type PaidResult } from '../../core/paid'
import { countDueBefore } from '../../core/schedule'
import { formatRupees } from '../../core/money'
import { maskMobile, normalizeMobile } from '../../core/mobile'
import {
  agreementSchema,
  customerSchema,
  optionalDate,
  optionalRupees,
  optionalWhole,
  type AgreementData
} from '../../shared/schemas'
import type { ImportPreview, ImportRow } from '../../shared/types'

export type Sheet = {
  fileName: string
  /** Every sheet in the file, and the one being read. */
  sheetNames: string[]
  sheetName: string
  /** Row number (1-based, as Excel shows it) of the headings. */
  headerRow: number
  headers: string[]
  rows: unknown[][]
  firstRow: number
  /** The first data rows as Excel shows them, for the column matching screen. */
  sample: string[][]
}

type Grid = { raw: unknown[][]; shown: string[][] }

const cells = (row: unknown[]): string[] => row.map((c) => String(c ?? '').trim())

function grid(ws: XLSX.WorkSheet): Grid {
  const opts = { header: 1 as const, defval: null, blankrows: true }
  return {
    raw: XLSX.utils.sheet_to_json<unknown[]>(ws, { ...opts, raw: true }),
    shown: XLSX.utils.sheet_to_json<string[]>(ws, { ...opts, raw: false, defval: '' })
  }
}

/**
 * Reads an .xlsx, .xls or .csv file (I1). Workbooks often open on a summary tab, so without a
 * choice the sheet whose headings match the most fields is used. Staff can pick another sheet
 * or heading row.
 */
export function readSheet(
  data: Uint8Array,
  fileName: string,
  choice: { sheet?: string; headerRow?: number } = {},
  /** Is this a saved layout? Saved layouts are found on any sheet and heading row. */
  known: (headers: string[]) => boolean = () => false
): Sheet {
  const isCsv = /\.csv$/i.test(fileName)
  // CSV is read as plain text so that 05/01/2027 is never turned into 1 May by a US date guess.
  const wb = XLSX.read(data, { type: 'array', raw: isCsv, dense: true })
  if (!wb.SheetNames.length) throw new Error('This file has no sheets')
  let sheetName = choice.sheet && wb.Sheets[choice.sheet] ? choice.sheet : ''
  let g: Grid | null = null
  let savedRow = 0
  if (!sheetName && !choice.headerRow) {
    for (const name of wb.SheetNames) {
      const candidate = grid(wb.Sheets[name])
      const r = candidate.raw
        .slice(0, 10)
        .findIndex((row) => (row ?? []).some((c) => c !== null) && known(cells(row)))
      if (r >= 0) {
        sheetName = name
        g = candidate
        savedRow = r + 1
        break
      }
    }
  }
  if (!sheetName) {
    let best = -1
    for (const name of wb.SheetNames) {
      const candidate = grid(wb.Sheets[name])
      const { score } = headerScore(candidate.raw)
      if (score > best) {
        best = score
        sheetName = name
        g = candidate
      }
    }
  }
  g ??= grid(wb.Sheets[sheetName])
  const all = g.raw
  const h =
    choice.headerRow && choice.headerRow >= 1 && choice.headerRow <= all.length
      ? choice.headerRow - 1
      : savedRow
        ? savedRow - 1
        : headerScore(all).row
  const headers = cells(all[h] ?? [])
  const rows: unknown[][] = []
  let firstRow = h + 2
  for (let r = h + 1; r < all.length; r++) {
    const row = all[r] ?? []
    if (row.some((c) => c !== null && String(c).trim() !== '')) {
      if (!rows.length) firstRow = r + 1
      rows.push(row)
    } else if (rows.length) {
      rows.push([]) // keep row numbers matching the sheet; skipped below
    }
  }
  // Excel shows long numbers like mobiles as 9.19877E+11; show the digits instead.
  const sample = g.shown.slice(firstRow - 1, firstRow + 2).map((r, k) =>
    headers.map((_, i) => {
      const raw = all[firstRow - 1 + k]?.[i]
      return typeof raw === 'number' && Math.abs(raw) >= 1e9 ? String(raw) : String(r[i] ?? '')
    })
  )
  return {
    fileName,
    sheetNames: wb.SheetNames,
    sheetName,
    headerRow: h + 1,
    headers,
    rows,
    firstRow,
    sample
  }
}

export function blankSheet(): Uint8Array {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet([BLANK_SHEET_COLUMNS])
  ws['!cols'] = BLANK_SHEET_COLUMNS.map((c) => ({ wch: Math.max(12, c.length + 2) }))
  XLSX.utils.book_append_sheet(wb, ws, 'Customers')
  return new Uint8Array(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer)
}

/** Remembered column matches (I2). */
export function rememberedMapping(db: Db, headers: string[]): Mapping | null {
  const row = db
    .prepare('SELECT mapping FROM import_mappings WHERE signature = ?')
    .get(signature(headers)) as { mapping: string } | undefined
  return row ? stored(row.mapping).fields : null
}

/** Saved as { fields, headers }; older rows hold the mapping alone. */
function stored(json: string): { fields: Mapping; headers: string[] | null } {
  const j = JSON.parse(json) as { fields?: Mapping; headers?: string[] } & Mapping
  return j.fields ? { fields: j.fields, headers: j.headers ?? null } : { fields: j, headers: null }
}

export const isSavedLayout = (db: Db, headers: string[]): boolean =>
  !!db.prepare('SELECT 1 FROM import_mappings WHERE signature = ?').get(signature(headers))

export type SavedLayout = { id: number; columns: string[]; fields: number; updatedAt: string }

/** Every Excel layout the office has imported, newest first. */
export function listLayouts(db: Db): SavedLayout[] {
  const rows = db
    .prepare(
      'SELECT id, signature, mapping, updated_at FROM import_mappings ORDER BY updated_at DESC'
    )
    .all() as { id: number; signature: string; mapping: string; updated_at: string }[]
  return rows.map((r) => {
    const s = stored(r.mapping)
    return {
      id: r.id,
      columns: (s.headers ?? r.signature.split('|')).filter(Boolean),
      fields: Object.values(s.fields).filter((v) => v !== null && v !== undefined).length,
      updatedAt: r.updated_at.slice(0, 10)
    }
  })
}

/** Forgets a layout, so the next sheet like it is matched afresh. Imported customers stay. */
export function forgetLayout(db: Db, id: number): void {
  db.prepare('DELETE FROM import_mappings WHERE id = ?').run(id)
  audit(db, 'layout_forgotten', String(id))
}

function saveMapping(db: Db, headers: string[], mapping: Mapping): void {
  db.prepare(
    `INSERT INTO import_mappings (signature, mapping) VALUES (?, ?)
     ON CONFLICT(signature) DO UPDATE SET mapping = excluded.mapping, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  ).run(signature(headers), JSON.stringify({ fields: mapping, headers }))
}

// ---- turning one row into a customer and an agreement ----

type Parsed = {
  customer: { name: string; mobile: string; altMobile: string | null; address: string }
  agreement: Omit<AgreementData, 'customerId' | 'paidCount'>
  paid: { emisPaid: number | null; paidUpTo: string | null; overduePaise: number | null }
  hasPaidInfo: boolean
  mapped: Set<FieldKey>
}

const agreementRowSchema = agreementSchema.omit({ customerId: true, paidCount: true })

function cellValue(row: unknown[], mapping: Mapping, key: FieldKey): unknown {
  const i = mapping[key]
  if (i === undefined || i === null) return null
  const v = row[i]
  if (v === null || v === undefined) return null
  return typeof v === 'string' ? v.trim() : v
}

/** Excel dates arrive as day numbers; typed dates arrive as text. */
function dateText(v: unknown): string | null {
  if (v === null || v === '') return null
  if (typeof v === 'number') return fromExcelSerial(v)
  return String(v)
}

/** '12 months', '12 EMIs' -> '12'; '2 years' -> '24'. Anything else is left for the check to reject. */
function months(t: string): string {
  const r =
    /^(\d+)\s*(months?|mths?|m|emis?|installments?|instalments?|(years?|yrs?|y))?\.?$/i.exec(t)
  if (!r) return t
  return r[3] ? String(Number(r[1]) * 12) : r[1]
}

function issues(e: { issues: { message: string }[] }): string[] {
  return e.issues.map((i) => i.message)
}

function parseRow(
  row: unknown[],
  mapping: Mapping,
  types: { name: string; vehicle: boolean }[]
): Parsed | string[] {
  const get = (k: FieldKey): unknown => cellValue(row, mapping, k)
  const str = (k: FieldKey): string => {
    const v = get(k)
    return v === null ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v)
  }
  const reasons: string[] = []

  // One cell sometimes holds two numbers, like "98765 43210 / 91234 56789": the second is
  // used as the second mobile when the sheet has no column for it.
  const phones = (typeof get('mobile') === 'number' ? String(get('mobile')) : str('mobile'))
    .split(/[/,;|&]|\bor\b/i)
    .map((t) => t.trim())
    .filter(Boolean)
  const c = customerSchema.safeParse({
    name: [str('name'), str('surname')].filter(Boolean).join(' '),
    mobile: phones[0] ?? '',
    // A landline as the second number is left out rather than failing the row.
    altMobile: str('altMobile') || (phones[1] && normalizeMobile(phones[1]).ok ? phones[1] : ''),
    address: str('address'),
    notes: ''
  })
  if (!c.success) reasons.push(...issues(c.error))

  const vehicleText = str('vehicleNo')
  let assetType = str('assetType')
  if (!assetType) {
    assetType = vehicleText
      ? (types.find((t) => t.vehicle)?.name ?? 'Vehicle')
      : (types.find((t) => !t.vehicle)?.name ?? 'Other')
  } else {
    const known = types.find((t) => t.name.toLowerCase() === assetType.toLowerCase())
    if (known) assetType = known.name
  }
  let due = get('dueDate')
  let startDate = dateText(get('startDate')) ?? ''
  // A first EMI date, when the sheet has one, decides the schedule: EMIs fall on its day, and
  // the start is kept only if it gives the same first EMI; otherwise it is one month earlier.
  const firstEmi = parseDate(dateText(get('firstEmiDate')) ?? '')
  if (firstEmi) {
    const f = parts(firstEmi)
    const start = parseDate(startDate)
    const s = start ? parts(start) : null
    if (!s || monthDate(s.y, s.m, 1, f.d) !== firstEmi) startDate = monthDate(f.y, f.m, -1, f.d)
    due = f.d
  }
  // A number under the due date is a day (1 to 31) or an Excel date; anything else is not
  // guessed at, so an amount in a wrong column cannot set the EMI day.
  if (typeof due === 'number' && (due < 1 || (due > 31 && (due < 20000 || due > 80000)))) {
    reasons.push('Due date: enter a day like 10, or a date')
    due = null
  }
  const a = agreementRowSchema.safeParse({
    assetType,
    vehicleNo: vehicleText,
    emiPaise: str('emi'),
    startDate,
    endDate: dateText(get('endDate')),
    tenureMonths: months(str('tenure')),
    dueDay: typeof due === 'number' && due > 31 ? dateText(due) : due === null ? null : String(due),
    agreementNo: str('agreementNo'),
    principalPaise: str('principal')
  })
  if (!a.success) reasons.push(...issues(a.error))
  if (a.success && types.find((t) => t.name === a.data.assetType)?.vehicle && !a.data.vehicleNo) {
    reasons.push('Vehicle number: missing for a vehicle')
  }

  const emisPaid = optionalWhole('EMIs paid', 600).safeParse(months(str('emisPaid')))
  const paidUpTo = optionalDate('Paid up to').safeParse(dateText(get('paidUpTo')))
  const overdue = optionalRupees('Overdue amount').safeParse(str('overdueAmount'))
  for (const r of [emisPaid, paidUpTo, overdue]) if (!r.success) reasons.push(...issues(r.error))

  if (
    reasons.length ||
    !c.success ||
    !a.success ||
    !emisPaid.success ||
    !paidUpTo.success ||
    !overdue.success
  ) {
    return reasons
  }
  const paid = { emisPaid: emisPaid.data, paidUpTo: paidUpTo.data, overduePaise: overdue.data }
  const mapped = new Set(FIELDS.map((f) => f.key).filter((k) => get(k) !== null && get(k) !== ''))
  return {
    customer: {
      name: c.data.name,
      mobile: c.data.mobile,
      altMobile: c.data.altMobile,
      address: c.data.address
    },
    agreement: a.data,
    paid,
    hasPaidInfo: paid.emisPaid !== null || paid.paidUpTo !== null || paid.overduePaise !== null,
    mapped
  }
}

// ---- finding agreements already in the app (I8) ----

type Existing = {
  id: number
  customerId: number
  agreementNo: string | null
  vehicleNo: string | null
  assetType: string
  startDate: string
  emiPaise: number
  tenureMonths: number | null
  firstDueDate: string | null
  principalPaise: number | null
  mobile: string
  name: string
  address: string
  altMobile: string | null
  paidCount: number
}

class Index {
  byNo = new Map<string, Existing[]>()
  byVehicle = new Map<string, Existing[]>()
  byMobile = new Map<string, Existing[]>()
  customerByMobile = new Map<string, number>()

  constructor(db: Db) {
    const rows = db
      .prepare(
        `SELECT a.id, a.customer_id AS customerId, a.agreement_no AS agreementNo, a.vehicle_no AS vehicleNo,
                a.asset_type AS assetType, a.start_date AS startDate, a.emi_paise AS emiPaise,
                a.tenure_months AS tenureMonths, a.first_due_date AS firstDueDate, a.principal_paise AS principalPaise,
                c.mobile, c.name, c.address, c.alt_mobile AS altMobile,
                (SELECT count(*) FROM installments i JOIN payments p ON p.installment_id = i.id AND p.undone_at IS NULL
                 WHERE i.agreement_id = a.id) AS paidCount
         FROM agreements a JOIN customers c ON c.id = a.customer_id`
      )
      .all() as Existing[]
    for (const r of rows) this.add(r)
    for (const c of db.prepare('SELECT id, mobile FROM customers ORDER BY id').all() as {
      id: number
      mobile: string
    }[]) {
      if (!this.customerByMobile.has(c.mobile)) this.customerByMobile.set(c.mobile, c.id)
    }
  }

  add(r: Existing): void {
    const push = (m: Map<string, Existing[]>, k: string): void => {
      m.set(k, [...(m.get(k) ?? []), r])
    }
    if (r.agreementNo) push(this.byNo, r.agreementNo.toUpperCase())
    if (r.vehicleNo) push(this.byVehicle, `${r.vehicleNo}|${r.startDate}`)
    push(this.byMobile, `${r.mobile}|${r.assetType.toLowerCase()}|${r.startDate}`)
  }

  /** Agreement number first; without one, vehicle and start date; without a vehicle, mobile, asset type and start date. */
  find(p: Parsed): Existing[] {
    const a = p.agreement
    if (a.agreementNo) {
      const hit = this.byNo.get(a.agreementNo.toUpperCase())
      if (hit) return hit
    }
    // An agreement typed in without a number can still be matched by its other details.
    const noNumber = (list: Existing[] | undefined): Existing[] =>
      (list ?? []).filter((e) => !a.agreementNo || !e.agreementNo)
    if (a.vehicleNo) return noNumber(this.byVehicle.get(`${a.vehicleNo}|${a.startDate}`))
    return noNumber(
      this.byMobile.get(`${p.customer.mobile}|${a.assetType.toLowerCase()}|${a.startDate}`)
    )
  }
}

// ---- preview and save ----

type Planned = ImportRow & {
  parsed?: Parsed
  existing?: Existing
  paidResult?: PaidResult
  updates?: Updates
}
type Updates = { customer: Partial<Existing>; agreement: Partial<Existing> }

const rs = (p: number): string => `₹${formatRupees(p)}`

function compare(
  p: Parsed,
  e: Existing
): { updates: Updates; changes: string[]; differences: string[] } {
  const changes: string[] = []
  const differences: string[] = []
  const updates: Updates = { customer: {}, agreement: {} }
  const c = p.customer
  const a = p.agreement
  const has = (k: FieldKey): boolean => p.mapped.has(k)

  if (has('name') && c.name !== e.name) {
    updates.customer.name = c.name
    changes.push(`Name: ${e.name} → ${c.name}`)
  }
  if (has('mobile') && c.mobile !== e.mobile) {
    updates.customer.mobile = c.mobile
    changes.push(`Mobile: ${maskMobile(e.mobile)} → ${maskMobile(c.mobile)}`)
  }
  if (has('altMobile') && c.altMobile !== e.altMobile) {
    updates.customer.altMobile = c.altMobile
    changes.push('Second mobile')
  }
  if (has('address') && c.address !== e.address) {
    updates.customer.address = c.address
    changes.push('Address')
  }
  if (has('agreementNo') && a.agreementNo && a.agreementNo !== e.agreementNo) {
    updates.agreement.agreementNo = a.agreementNo
    changes.push(`Agreement number: ${a.agreementNo}`)
  }
  if (has('vehicleNo') && a.vehicleNo && a.vehicleNo !== e.vehicleNo) {
    updates.agreement.vehicleNo = a.vehicleNo
    changes.push(`Vehicle: ${a.vehicleNo}`)
  }
  if (has('principal') && a.principalPaise !== null && a.principalPaise !== e.principalPaise) {
    updates.agreement.principalPaise = a.principalPaise
    changes.push(`Principal: ${rs(a.principalPaise)}`)
  }

  // Schedule and payments are never changed by an import (I7, I10). Show staff what differs.
  if (a.emiPaise !== e.emiPaise)
    differences.push(`EMI is ${rs(a.emiPaise)} in the sheet, ${rs(e.emiPaise)} in the app`)
  const s = scheduleFor({ ...a, customerId: e.customerId, paidCount: null })
  if (!s.needsCheck && e.firstDueDate && s.firstDueDate !== e.firstDueDate) {
    differences.push('EMI dates in the sheet differ from the app')
  }
  if (!s.needsCheck && e.tenureMonths && s.tenureMonths !== e.tenureMonths) {
    differences.push(`Tenure is ${s.tenureMonths} in the sheet, ${e.tenureMonths} in the app`)
  }
  return { updates, changes, differences }
}

function plan(db: Db, sheet: Sheet, mapping: Mapping, today: string): Planned[] {
  const types = getAssetTypes(db)
  const settings = getReminderSettings(db)
  const index = new Index(db)
  const seen = new Map<string, number>()
  const out: Planned[] = []

  sheet.rows.forEach((row, i) => {
    if (!row.some((c) => c !== null && String(c).trim() !== '')) return
    const rowNo = sheet.firstRow + i
    const base: ImportRow = {
      row: rowNo,
      name: String(cellValue(row, mapping, 'name') ?? ''),
      status: 'rejected',
      reasons: [],
      changes: [],
      differences: [],
      firstDueDate: null,
      lastDueDate: null,
      paid: '',
      overdueNow: 0,
      remindersToday: 0
    }
    const p = parseRow(row, mapping, types)
    if (Array.isArray(p)) {
      out.push({ ...base, reasons: p })
      return
    }
    const key = p.agreement.agreementNo
      ? `no:${p.agreement.agreementNo.toUpperCase()}`
      : `${p.agreement.vehicleNo ?? p.customer.mobile}|${p.agreement.startDate}`
    if (seen.has(key)) {
      out.push({ ...base, reasons: [`Same agreement as row ${seen.get(key)}`] })
      return
    }
    seen.set(key, rowNo)

    const s = scheduleFor({ ...p.agreement, customerId: 1, paidCount: null })
    if (!s.needsCheck) {
      base.firstDueDate = s.firstDueDate
      base.lastDueDate = s.dueDates[s.dueDates.length - 1]
    }

    const matches = index.find(p)
    if (matches.length > 1) {
      out.push({
        ...base,
        reasons: ['Matches more than one agreement in the app. Please check by hand.']
      })
      return
    }
    if (matches.length === 1) {
      const e = matches[0]
      const { updates, changes, differences } = compare(p, e)
      if (p.hasPaidInfo && !s.needsCheck) {
        const r = paidFromSheet(p.paid, s.dueDates, p.agreement.emiPaise, today)
        if (r.kind === 'sheet' && r.count !== e.paidCount) {
          differences.push(
            `Sheet says ${r.count} EMIs paid, the app has ${e.paidCount}. Not changed.`
          )
        }
      }
      out.push({
        ...base,
        name: p.customer.name,
        status: changes.length ? 'updated' : 'unchanged',
        changes,
        differences,
        parsed: p,
        existing: e,
        updates
      })
      return
    }

    // New agreement
    let paidResult: PaidResult | undefined
    let paid: string
    let overdueNow = 0
    if (s.needsCheck) {
      paid = `Needs checking: ${s.reason}`
    } else {
      paidResult = paidFromSheet(p.paid, s.dueDates, p.agreement.emiPaise, today)
      if (paidResult.kind === 'check') paid = `Needs checking: ${paidResult.reason}`
      else {
        paid =
          paidResult.kind === 'assumed'
            ? `${paidResult.count} assumed paid`
            : `${paidResult.count} paid`
        overdueNow = Math.max(0, countDueBefore(s.dueDates, today) - paidResult.count)
      }
    }
    const remindersToday =
      paidResult && paidResult.kind !== 'check' && !s.needsCheck
        ? remindersTodayFor(
            {
              id: 0,
              paused: false,
              needsCheck: false,
              unpaid: s.dueDates
                .slice(paidResult.count)
                .map((d, k) => ({ id: k + 1, dueDate: d, amountPaise: p.agreement.emiPaise }))
            },
            settings,
            today
          )
        : 0
    out.push({
      ...base,
      name: p.customer.name,
      status: 'new',
      paid,
      overdueNow,
      remindersToday,
      parsed: p,
      paidResult
    })
  })
  return out
}

function summarise(rows: Planned[]): ImportPreview {
  const count = (s: ImportRow['status']): number => rows.filter((r) => r.status === s).length
  return {
    counts: {
      new: count('new'),
      updated: count('updated'),
      unchanged: count('unchanged'),
      rejected: count('rejected')
    },
    rows: rows.map(({ parsed: _p, existing: _e, paidResult: _r, updates: _u, ...r }) => r)
  }
}

export function previewImport(
  db: Db,
  sheet: Sheet,
  mapping: Mapping,
  today: string
): ImportPreview {
  return summarise(plan(db, sheet, mapping, today))
}

/** Saves the import in one transaction and remembers the column match. Nothing is saved before this. */
export function confirmImport(
  db: Db,
  sheet: Sheet,
  mapping: Mapping,
  today: string
): ImportPreview {
  const rows = plan(db, sheet, mapping, today)
  const result = summarise(rows)
  tx(db, () => {
    const customerByMobile = new Index(db).customerByMobile
    const upCustomer = db.prepare(
      `UPDATE customers SET name = coalesce(?, name), mobile = coalesce(?, mobile), alt_mobile = CASE WHEN ? THEN ? ELSE alt_mobile END,
              address = coalesce(?, address), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
    const upAgreement = db.prepare(
      `UPDATE agreements SET agreement_no = coalesce(?, agreement_no), vehicle_no = coalesce(?, vehicle_no),
              principal_paise = coalesce(?, principal_paise), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
    for (const r of rows) {
      if (r.status === 'updated' && r.existing && r.updates) {
        const c = r.updates.customer
        const a = r.updates.agreement
        upCustomer.run(
          c.name ?? null,
          c.mobile ?? null,
          'altMobile' in c ? 1 : 0,
          c.altMobile ?? null,
          c.address ?? null,
          r.existing.customerId
        )
        upAgreement.run(
          a.agreementNo ?? null,
          a.vehicleNo ?? null,
          a.principalPaise ?? null,
          r.existing.id
        )
      }
      if (r.status === 'new' && r.parsed) {
        const p = r.parsed
        let customerId = customerByMobile.get(p.customer.mobile)
        if (!customerId) {
          customerId = insertCustomer(db, { ...p.customer, notes: '' })
          customerByMobile.set(p.customer.mobile, customerId)
        }
        const pr = r.paidResult
        addAgreement(
          db,
          { ...p.agreement, customerId, paidCount: null },
          today,
          'import',
          pr && pr.kind !== 'check'
            ? { source: pr.kind === 'sheet' ? 'import' : 'assumed', count: pr.count }
            : undefined,
          pr?.kind === 'check' ? pr.reason : undefined
        )
      }
    }
    saveMapping(db, sheet.headers, mapping)
    db.prepare('INSERT INTO import_batches (file_name, summary) VALUES (?, ?)').run(
      sheet.fileName,
      JSON.stringify(result.counts)
    )
    audit(db, 'import', JSON.stringify({ file: sheet.fileName, ...result.counts }))
  })
  return result
}

/** Rejected rows with their reasons, as a sheet staff can fix and import again (I11). */
export function rejectedSheet(sheet: Sheet, preview: ImportPreview): Uint8Array {
  const bad = new Set(preview.rows.filter((r) => r.status === 'rejected').map((r) => r.row))
  const reasons = new Map(preview.rows.map((r) => [r.row, r.reasons.join('; ')]))
  const aoa: unknown[][] = [[...sheet.headers, 'Problem']]
  sheet.rows.forEach((row, i) => {
    const rowNo = sheet.firstRow + i
    if (bad.has(rowNo))
      aoa.push([...sheet.headers.map((_, j) => row[j] ?? null), reasons.get(rowNo)])
  })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Rejected')
  return new Uint8Array(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer)
}
