import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { openDb, type Db } from '../../src/main/db/connection'
import {
  blankSheet,
  confirmImport,
  previewImport,
  readSheet,
  rejectedSheet,
  rememberedMapping,
  type Sheet
} from '../../src/main/services/import'
import { listOldDues, markBehind } from '../../src/main/services/oldDues'
import { getCustomerAgreements } from '../../src/main/db/agreements'
import { autoMatch, missingRequired } from '../../src/core/columns'

const TODAY = '2027-02-01'
const load = (name: string): Sheet => readSheet(readFileSync(`tests/fixtures/${name}`), name)

function statuses(db: Db, name: string, today = TODAY): string[] {
  const c = db.prepare('SELECT id FROM customers WHERE name = ?').get(name) as { id: number }
  return getCustomerAgreements(db, c.id, today)[0].installments.map((i) => i.status)
}
const count = (list: string[], s: string): number => list.filter((x) => x === s).length

describe.each(['clean.xlsx', 'old.xls', 'sample.csv'])('importing %s', (file) => {
  it('reads every row with the right dates and mobiles (I1, I3, I4, I5)', () => {
    const db = openDb(':memory:')
    const sheet = load(file)
    const mapping = autoMatch(sheet.headers)
    expect(missingRequired(mapping)).toEqual([])
    const preview = previewImport(db, sheet, mapping, TODAY)
    expect(preview.counts).toEqual({ new: 10, updated: 0, unchanged: 0, rejected: 0 })
    expect(preview.rows[0]).toMatchObject({
      row: 2,
      firstDueDate: '2027-02-05',
      lastDueDate: '2028-01-05'
    })

    // Nothing is saved before confirming
    expect(db.prepare('SELECT count(*) AS n FROM customers').get()).toEqual({ n: 0 })

    confirmImport(db, sheet, mapping, TODAY)
    const mobile = db.prepare("SELECT mobile FROM customers WHERE name = 'Asha Demo'").get()
    expect(mobile).toEqual({ mobile: '919876500001' })

    // EMIs paid = 6 with 8 due: 6 received, 2 overdue
    const chitra = statuses(db, 'Chitra Test')
    expect(count(chitra, 'received')).toBe(6)
    expect(count(chitra, 'overdue')).toBe(2)

    // No paid information: everything due before today is assumed paid, nothing overdue
    const bharat = statuses(db, 'Bharat Sample')
    expect(count(bharat, 'assumed')).toBe(8)
    expect(count(bharat, 'overdue')).toBe(0)
    expect(count(statuses(db, 'Farhan Mock'), 'overdue')).toBe(0)
  })
})

describe('import rules', () => {
  it('importing the same file twice changes nothing (I9) and the match is remembered (I2)', () => {
    const db = openDb(':memory:')
    const sheet = load('clean.xlsx')
    const mapping = autoMatch(sheet.headers)
    confirmImport(db, sheet, mapping, TODAY)
    expect(rememberedMapping(db, sheet.headers)).toEqual(mapping)
    const again = previewImport(db, sheet, mapping, TODAY)
    expect(again.counts).toEqual({ new: 0, updated: 0, unchanged: 10, rejected: 0 })
  })

  it('an 8-month-old agreement marked 2 behind has exactly 2 overdue EMIs (I6)', () => {
    const db = openDb(':memory:')
    const sheet = load('clean.xlsx')
    confirmImport(db, sheet, autoMatch(sheet.headers), TODAY)
    const list = listOldDues(db)
    const bharat = list.find((d) => d.name === 'Bharat Sample')!
    expect(bharat.assumedCount).toBe(8)
    expect(list[0].latestDue >= list[list.length - 1].latestDue).toBe(true)

    markBehind(db, bharat.agreementId, 2, new Date())
    const s = statuses(db, 'Bharat Sample')
    expect(count(s, 'overdue')).toBe(2)
    expect(count(s, 'assumed')).toBe(6)
    expect(s[6]).toBe('overdue') // the latest two
    expect(s[7]).toBe('overdue')
    expect(listOldDues(db).some((d) => d.name === 'Bharat Sample')).toBe(false)
  })

  it("importing next month's sheet never marks an unpaid EMI as paid (I7)", () => {
    const db = openDb(':memory:')
    const sheet = load('clean.xlsx')
    const mapping = autoMatch(sheet.headers)
    confirmImport(db, sheet, mapping, TODAY)
    const next = previewImport(db, sheet, mapping, '2027-03-01')
    expect(next.counts.new).toBe(0)
    confirmImport(db, sheet, mapping, '2027-03-01')
    // Asha's first EMI fell due on 5 Feb and was never ticked
    expect(statuses(db, 'Asha Demo', '2027-03-01')[0]).toBe('overdue')
  })

  it('an import never removes a Received tick and lists differences instead (I10)', () => {
    const db = openDb(':memory:')
    const sheet = load('clean.xlsx')
    const mapping = autoMatch(sheet.headers)
    confirmImport(db, sheet, mapping, TODAY)
    // Staff tick Chitra's 7th EMI in the app
    db.prepare(
      `INSERT INTO payments (installment_id, amount_paise, received_on, source)
       SELECT i.id, i.amount_paise, ?, 'staff' FROM installments i JOIN agreements a ON a.id = i.agreement_id
       WHERE a.agreement_no = 'DEMO-003' AND i.seq = 7`
    ).run(TODAY)
    const p = previewImport(db, sheet, mapping, TODAY)
    const row = p.rows.find((r) => r.name === 'Chitra Test')!
    expect(row.differences.join()).toMatch(/Sheet says 6 EMIs paid, the app has 7/)
    confirmImport(db, sheet, mapping, TODAY)
    expect(count(statuses(db, 'Chitra Test'), 'received')).toBe(7)
  })

  it('a messy sheet: title rows, number mobiles, overdue amounts, bad and repeated rows (I4, I11)', () => {
    const db = openDb(':memory:')
    const sheet = load('messy.xlsx')
    const mapping = autoMatch(sheet.headers)
    expect(missingRequired(mapping)).toEqual([])
    const p = previewImport(db, sheet, mapping, TODAY)
    expect(p.counts).toEqual({ new: 3, updated: 0, unchanged: 0, rejected: 3 })
    const rejected = p.rows.filter((r) => r.status === 'rejected')
    expect(rejected.map((r) => r.row)).toEqual([7, 8, 10])
    expect(rejected[0].reasons.join()).toMatch(/Mobile: .*10 digits/)
    expect(rejected[1].reasons.join()).toMatch(/Monthly EMI/)
    expect(rejected[2].reasons.join()).toMatch(/Same agreement as row 4/)

    confirmImport(db, sheet, mapping, TODAY)
    // Overdue Rs 10,000 on a Rs 5,000 EMI: 6 received, 2 overdue
    const kavita = statuses(db, 'Kavita Demo')
    expect(count(kavita, 'received')).toBe(6)
    expect(count(kavita, 'overdue')).toBe(2)
    // Overdue 0 means all due EMIs are paid
    expect(count(statuses(db, 'Lalit Sample'), 'overdue')).toBe(0)
    // Overdue that is not a whole number of EMIs needs checking
    const odd = db
      .prepare("SELECT needs_check AS n FROM agreements WHERE vehicle_no = 'MH02BB0015'")
      .get()
    expect(odd).toEqual({ n: 1 })

    const bad = readSheet(rejectedSheet(sheet, p), 'rejected.xlsx')
    expect(bad.rows).toHaveLength(3)
    expect(bad.headers.at(-1)).toBe('Problem')
  })

  it('a blank sheet filled in imports with no matching (I12)', () => {
    const sheet = readSheet(blankSheet(), 'blank.xlsx')
    expect(missingRequired(autoMatch(sheet.headers))).toEqual([])
    expect(Object.keys(autoMatch(sheet.headers))).toHaveLength(13)
  })

  it('5,000 rows import quickly', () => {
    const db = openDb(':memory:')
    const sheet = load('big.xlsx')
    const mapping = autoMatch(sheet.headers)
    const t = Date.now()
    const p = confirmImport(db, sheet, mapping, TODAY)
    expect(p.counts.new).toBe(5000)
    expect(Date.now() - t).toBeLessThan(15000)
    expect(previewImport(db, sheet, mapping, TODAY).counts.unchanged).toBe(5000)
  })
})
