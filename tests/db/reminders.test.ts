import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { openDb, type Db } from '../../src/main/db/connection'
import { insertCustomer, setPaused } from '../../src/main/db/customers'
import { getReminderSettings } from '../../src/main/db/reminders'
import { createAgreement } from '../../src/main/services/agreements'
import { tickReceived, undoPayment } from '../../src/main/services/payments'
import { previewWeek } from '../../src/main/services/reminders'
import { thisMonth } from '../../src/main/services/thisMonth'
import { confirmImport, readSheet } from '../../src/main/services/import'
import { saveCompany } from '../../src/main/db/company'
import { autoMatch } from '../../src/core/columns'
import { agreementSchema, customerSchema } from '../../src/shared/schemas'

function setup(): { db: Db; agreementId: number; customerId: number } {
  const db = openDb(':memory:')
  saveCompany(db, {
    name: 'Test Finance',
    phone: '98765 00000',
    address: '',
    grievanceName: 'G Officer',
    grievancePhone: '98765 11111',
    grievanceEmail: '',
    grievanceAddress: ''
  })
  const customerId = insertCustomer(
    db,
    customerSchema.parse({ name: 'Test Kumar', mobile: '9876543210' })
  )
  const agreementId = createAgreement(
    db,
    agreementSchema.parse({
      customerId,
      assetType: 'Car',
      vehicleNo: 'MH12AB1234',
      emiPaise: '5000',
      startDate: '2027-01-05',
      tenureMonths: '12'
    }),
    '2027-01-05'
  )
  return { db, agreementId, customerId }
}
const firstInstallment = (db: Db): number =>
  (db.prepare('SELECT id FROM installments ORDER BY due_date LIMIT 1').get() as { id: number }).id

const names = (days: ReturnType<typeof previewWeek>): string[] =>
  days.flatMap((d) => d.items.map((i) => `${d.date} ${i.kind} ${i.channel}`))

describe('7-day preview (R6)', () => {
  it('shows the upcoming reminder with the right wording', () => {
    const { db } = setup()
    const days = previewWeek(db, getReminderSettings(db), '2027-01-30')
    expect(names(days)).toEqual(['2027-01-31 upcoming whatsapp', '2027-02-05 due_today whatsapp'])
    expect(days[1].items[0].body).toBe(
      'Dear Test Kumar, your EMI of Rs 5,000 for MH12AB1234 is due on 5 Feb 2027. Please ignore this if already paid. Test Finance 98765 00000'
    )
  })

  it('a ticked customer leaves the preview, and comes back after undo (P3, P4)', () => {
    const { db } = setup()
    const inst = firstInstallment(db)
    const paymentId = tickReceived(db, inst, '2027-01-30')
    expect(names(previewWeek(db, getReminderSettings(db), '2027-01-30'))).toEqual([])
    expect(() => tickReceived(db, inst, '2027-01-30')).toThrow(/already received/)

    expect(() => undoPayment(db, paymentId, ' ', new Date())).toThrow(/Reason/)
    undoPayment(db, paymentId, 'Ticked the wrong customer', new Date())
    expect(names(previewWeek(db, getReminderSettings(db), '2027-01-30'))).toHaveLength(2)
    // Both actions stay in the history
    const rows = db.prepare('SELECT undo_reason AS r FROM payments').all()
    expect(rows).toEqual([{ r: 'Ticked the wrong customer' }])
  })

  it('a paused customer gets nothing (C7)', () => {
    const { db, customerId } = setup()
    setPaused(db, customerId, true)
    expect(names(previewWeek(db, getReminderSettings(db), '2027-01-30'))).toEqual([])
  })

  it('overdue uses the SMS wording with the grievance officer', () => {
    const { db } = setup()
    const days = previewWeek(db, getReminderSettings(db), '2027-02-08')
    expect(days[0].items[0]).toMatchObject({ kind: 'overdue', channel: 'sms' })
    expect(days[0].items[0].body).toBe(
      'Dear Test Kumar, Rs 5,000 for MH12AB1234 has not been received as per our records. Please pay or call us on 98765 00000. Test Finance Grievance officer: G Officer, 98765 11111'
    )
  })

  it('an imported sheet with no paid information plans no overdue message (acceptance step 3)', () => {
    const db = openDb(':memory:')
    const sheet = readSheet(readFileSync('tests/fixtures/clean.xlsx'), 'clean.xlsx')
    confirmImport(db, sheet, autoMatch(sheet.headers), '2027-02-01')
    const overdue = previewWeek(db, getReminderSettings(db), '2027-02-01')[0].items.filter(
      (i) => i.kind === 'overdue'
    )
    // Only Chitra, whose sheet says 6 of 8 paid, is overdue
    expect([...new Set(overdue.map((i) => i.name))]).toEqual(['Chitra Test'])
  })
})

describe('This month screen (P1, P2)', () => {
  it('shows this month and older unpaid EMIs, each with its own tick', () => {
    const { db } = setup()
    let [row] = thisMonth(db, '2027-03-10')
    expect(row.emis.map((e) => `${e.dueDate} ${e.status}`)).toEqual([
      '2027-02-05 overdue',
      '2027-03-05 overdue'
    ])
    tickReceived(db, row.emis[0].installmentId, '2027-03-10')
    ;[row] = thisMonth(db, '2027-03-10')
    expect(row.emis.map((e) => e.status)).toEqual(['overdue'])
  })
})
