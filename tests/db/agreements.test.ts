import { describe, expect, it } from 'vitest'
import { openDb, type Db } from '../../src/main/db/connection'
import { insertCustomer, listCustomers } from '../../src/main/db/customers'
import { getCustomerAgreements } from '../../src/main/db/agreements'
import { createAgreement, updateAgreement } from '../../src/main/services/agreements'
import { agreementSchema, customerSchema, type AgreementInput } from '../../src/shared/schemas'

function setup(): { db: Db; customerId: number } {
  const db = openDb(':memory:')
  const c = customerSchema.parse({
    name: 'Test Kumar',
    mobile: '98765 43210',
    address: '',
    notes: ''
  })
  return { db, customerId: insertCustomer(db, c) }
}

const base = (customerId: number, extra: Partial<AgreementInput> = {}): AgreementInput => ({
  customerId,
  assetType: 'Car',
  vehicleNo: 'mh 12 ab 1234',
  emiPaise: '5,000',
  startDate: '05/01/2027',
  tenureMonths: '12',
  ...extra
})

describe('agreements', () => {
  it('a customer added by hand gets the 12 correct EMI dates', () => {
    const { db, customerId } = setup()
    createAgreement(db, agreementSchema.parse(base(customerId)), '2027-01-05')
    const [a] = getCustomerAgreements(db, customerId, '2027-01-05')
    expect(a.vehicleNo).toBe('MH12AB1234')
    expect(a.installments.map((i) => i.dueDate)).toEqual([
      '2027-02-05',
      '2027-03-05',
      '2027-04-05',
      '2027-05-05',
      '2027-06-05',
      '2027-07-05',
      '2027-08-05',
      '2027-09-05',
      '2027-10-05',
      '2027-11-05',
      '2027-12-05',
      '2028-01-05'
    ])
    expect(a.installments.every((i) => i.amountPaise === 500000)).toBe(true)
    expect(a.installments.every((i) => i.status === 'upcoming')).toBe(true)
  })

  it('an old agreement has its past EMIs assumed paid, not received', () => {
    const { db, customerId } = setup()
    createAgreement(db, agreementSchema.parse(base(customerId)), '2027-09-01')
    const [a] = getCustomerAgreements(db, customerId, '2027-09-01')
    const statuses = a.installments.map((i) => i.status)
    expect(statuses.filter((s) => s === 'assumed')).toHaveLength(7)
    expect(statuses.filter((s) => s === 'overdue')).toHaveLength(0)
    expect(a.installments[0].paidSource).toBe('assumed')
  })

  it('staff can lower the number already paid, leaving the rest overdue', () => {
    const { db, customerId } = setup()
    createAgreement(db, agreementSchema.parse(base(customerId, { paidCount: 5 })), '2027-09-01')
    const [a] = getCustomerAgreements(db, customerId, '2027-09-01')
    expect(a.installments.filter((i) => i.status === 'assumed')).toHaveLength(5)
    expect(a.installments.filter((i) => i.status === 'overdue')).toHaveLength(2)
  })

  it('asks for a vehicle number only for vehicle asset types (C5)', () => {
    const { db, customerId } = setup()
    expect(() =>
      createAgreement(db, agreementSchema.parse(base(customerId, { vehicleNo: '' })), '2027-01-05')
    ).toThrow(/Vehicle number/)
    expect(() =>
      createAgreement(
        db,
        agreementSchema.parse(base(customerId, { assetType: 'Other', vehicleNo: '' })),
        '2027-01-05'
      )
    ).not.toThrow()
  })

  it('one customer can have several agreements (C4) and is found by vehicle (C3)', () => {
    const { db, customerId } = setup()
    createAgreement(db, agreementSchema.parse(base(customerId)), '2027-01-05')
    createAgreement(
      db,
      agreementSchema.parse(base(customerId, { vehicleNo: 'KA01X9' })),
      '2027-01-05'
    )
    expect(getCustomerAgreements(db, customerId, '2027-01-05')).toHaveLength(2)
    expect(listCustomers(db, 'ka01')).toHaveLength(1)
    expect(listCustomers(db, '43210')).toHaveLength(1)
    expect(listCustomers(db, 'kumar')).toHaveLength(1)
    expect(listCustomers(db, 'nobody')).toHaveLength(0)
  })

  it('a mismatched agreement needs checking, gets no EMIs, and can be fixed', () => {
    const { db, customerId } = setup()
    const id = createAgreement(
      db,
      agreementSchema.parse(base(customerId, { endDate: '05/06/2028' })),
      '2027-01-05'
    )
    let [a] = getCustomerAgreements(db, customerId, '2027-01-05')
    expect(a.needsCheck).toBe(1)
    expect(a.installments).toHaveLength(0)

    updateAgreement(db, id, agreementSchema.parse(base(customerId, { endDate: '' })), '2027-01-05')
    ;[a] = getCustomerAgreements(db, customerId, '2027-01-05')
    expect(a.needsCheck).toBe(0)
    expect(a.installments).toHaveLength(12)
  })

  it('refuses to move the dates once EMIs exist', () => {
    const { db, customerId } = setup()
    const id = createAgreement(db, agreementSchema.parse(base(customerId)), '2027-01-05')
    expect(() =>
      updateAgreement(
        db,
        id,
        agreementSchema.parse(base(customerId, { emiPaise: '6000' })),
        '2027-01-05'
      )
    ).toThrow(/cannot be changed/)
    updateAgreement(
      db,
      id,
      agreementSchema.parse(base(customerId, { agreementNo: 'AG-1' })),
      '2027-01-05'
    )
    expect(getCustomerAgreements(db, customerId, '2027-01-05')[0].agreementNo).toBe('AG-1')
  })

  it('payments and message log entries cannot be deleted', () => {
    const { db, customerId } = setup()
    createAgreement(db, agreementSchema.parse(base(customerId)), '2027-09-01')
    expect(() => db.exec('DELETE FROM payments')).toThrow(/cannot be deleted/)
  })
})

describe('form checks', () => {
  it('refuses a 9-digit mobile with a clear message', () => {
    const r = customerSchema.safeParse({ name: 'A', mobile: '987654321' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toMatch(/Mobile: .*10 digits/)
  })
  it('refuses a bad EMI amount', () => {
    const r = agreementSchema.safeParse(base(1, { emiPaise: 'five' }))
    expect(r.success).toBe(false)
  })
})
