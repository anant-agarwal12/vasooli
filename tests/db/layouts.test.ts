// Sheets kept in other businesses' own layouts. All names and numbers are made up.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { openDb, type Db } from '../../src/main/db/connection'
import { confirmImport, previewImport, readSheet } from '../../src/main/services/import'
import { getCustomerAgreements } from '../../src/main/db/agreements'
import { matchSheet, missingRequired, signature } from '../../src/core/columns'
import { rupeesToPaise } from '../../src/core/money'

const TODAY = '2027-02-01'
const file = (name: string): Uint8Array => readFileSync(`tests/fixtures/${name}`)

function agreementsOf(db: Db, name: string): ReturnType<typeof getCustomerAgreements> {
  const c = db.prepare('SELECT id FROM customers WHERE name = ?').get(name) as { id: number }
  return getCustomerAgreements(db, c.id, TODAY)
}

describe('a sheet in another business layout', () => {
  const sheet = readSheet(file('other-layout.xlsx'), 'other-layout.xlsx')
  const { mapping, guessed } = matchSheet(sheet.headers, sheet.rows)
  const col = (header: string): number => sheet.headers.indexOf(header)

  it('finds the data tab and the heading row by itself', () => {
    expect(sheet.sheetNames).toEqual(['Summary', 'Loans'])
    expect(sheet.sheetName).toBe('Loans')
    expect(sheet.headerRow).toBe(3)
  })

  it('matches columns by header, and the phone column by its values', () => {
    expect(mapping).toMatchObject({
      name: col('First Name'),
      surname: col('Surname'),
      agreementNo: col('Loan A/c No'),
      vehicleNo: col('Reg. Number'),
      emi: col('EMI (Rs.)'),
      tenure: col('Period'),
      firstEmiDate: col('First EMI Date'),
      mobile: col('Ph / WhatsApp')
    })
    expect(guessed).toEqual(['mobile'])
    expect(missingRequired(mapping)).toEqual([])
  })

  it('never uses date of birth, customer ID, overdue days or outstanding', () => {
    const used = new Set(Object.values(mapping))
    for (const h of ['Date of Birth', 'Customer ID', 'Overdue Days', 'Outstanding'])
      expect(used.has(col(h))).toBe(false)
  })

  it('imports with joined names, split phones, messy amounts and no false overdue', () => {
    const db = openDb(':memory:')
    const first = confirmImport(db, sheet, mapping, TODAY)
    expect(first.counts).toEqual({ new: 3, updated: 0, unchanged: 0, rejected: 0 })

    const nitin = db
      .prepare("SELECT mobile, alt_mobile AS alt FROM customers WHERE name = 'Nitin Sample'")
      .get()
    expect(nitin).toEqual({ mobile: '919876500102', alt: '919876500202' })

    const meena = agreementsOf(db, 'Meena Demo')[0]
    expect(meena.emiPaise).toBe(500000)
    expect(meena.installments).toHaveLength(12)
    expect(meena.installments[0].dueDate).toBe('2026-10-10') // the first EMI date in the sheet
    const omkar = agreementsOf(db, 'Omkar Test')[0]
    expect(omkar.installments).toHaveLength(24) // "2 years"
    expect(omkar.installments[0].dueDate).toBe('2027-01-05')

    // No paid column: earlier EMIs are assumed paid, nobody is overdue (overdue days is ignored).
    const overdue = db
      .prepare(
        `SELECT count(*) AS n FROM installments i WHERE i.due_date < ?
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.installment_id = i.id AND p.undone_at IS NULL)`
      )
      .get(TODAY) as { n: number }
    expect(overdue.n).toBe(0)

    // The same file again changes nothing and adds nothing.
    const again = previewImport(db, sheet, mapping, TODAY)
    expect(again.counts).toEqual({ new: 0, updated: 0, unchanged: 3, rejected: 0 })
  })

  it('lets staff choose another sheet and heading row', () => {
    const other = readSheet(file('other-layout.xlsx'), 'other-layout.xlsx', {
      sheet: 'Summary',
      headerRow: 2
    })
    expect(other.sheetName).toBe('Summary')
    expect(other.headers).toEqual(['Branch', 'Loans', 'Collected'])
  })
})

describe('Hindi headings', () => {
  it('match and import', () => {
    const sheet = readSheet(file('hindi.xlsx'), 'hindi.xlsx')
    const { mapping } = matchSheet(sheet.headers, sheet.rows)
    expect(missingRequired(mapping)).toEqual([])
    const db = openDb(':memory:')
    expect(confirmImport(db, sheet, mapping, TODAY).counts.new).toBe(2)
  })

  it('keep their own signature, so a remembered match is never mixed up', () => {
    expect(signature(['नाम', 'मोबाइल'])).not.toBe(signature(['पता', 'फोन']))
    expect(signature(['Customer Name', 'Mobile No.'])).toBe('customername|mobileno')
  })
})

describe('messy cells', () => {
  it('reads amounts the way offices write them', () => {
    expect(rupeesToPaise('5,000/-')).toBe(500000)
    expect(rupeesToPaise('Rs. 4,500')).toBe(450000)
    expect(rupeesToPaise('INR 6000.50')).toBe(600050)
    expect(rupeesToPaise('5000 approx')).toBeNull()
  })
})
