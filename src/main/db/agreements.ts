import type { Db } from './connection'
import type { Agreement, AgreementView, InstallmentView } from '../../shared/types'
import type { AgreementData } from '../../shared/schemas'
import { emiStatus, type PaymentSource } from '../../core/status'
import { paymentHistory } from '../services/payments'

export const AGREEMENT_COLUMNS = `id, customer_id AS customerId, agreement_no AS agreementNo, asset_type AS assetType,
  vehicle_no AS vehicleNo, principal_paise AS principalPaise, emi_paise AS emiPaise,
  tenure_months AS tenureMonths, start_date AS startDate, end_date AS endDate, due_day AS dueDay,
  first_due_date AS firstDueDate, needs_check AS needsCheck, check_reason AS checkReason,
  dues_checked AS duesChecked, source`

export type ScheduleFields = {
  tenureMonths: number | null
  endDate: string | null
  dueDay: number | null
  firstDueDate: string | null
  needsCheck: boolean
  checkReason: string | null
}

export function insertAgreement(
  db: Db,
  a: AgreementData,
  s: ScheduleFields,
  source: 'manual' | 'import'
): number {
  const r = db
    .prepare(
      `INSERT INTO agreements (company_id, customer_id, agreement_no, asset_type, vehicle_no,
         principal_paise, emi_paise, tenure_months, start_date, end_date, due_day, first_due_date,
         needs_check, check_reason, source)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      a.customerId,
      a.agreementNo,
      a.assetType,
      a.vehicleNo,
      a.principalPaise,
      a.emiPaise,
      s.tenureMonths,
      a.startDate,
      s.endDate,
      s.dueDay,
      s.firstDueDate,
      s.needsCheck ? 1 : 0,
      s.checkReason,
      source
    )
  return Number(r.lastInsertRowid)
}

export function updateAgreementRow(db: Db, id: number, a: AgreementData, s: ScheduleFields): void {
  db.prepare(
    `UPDATE agreements SET agreement_no = ?, asset_type = ?, vehicle_no = ?, principal_paise = ?,
       emi_paise = ?, tenure_months = ?, start_date = ?, end_date = ?, due_day = ?, first_due_date = ?,
       needs_check = ?, check_reason = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  ).run(
    a.agreementNo,
    a.assetType,
    a.vehicleNo,
    a.principalPaise,
    a.emiPaise,
    s.tenureMonths,
    a.startDate,
    s.endDate,
    s.dueDay,
    s.firstDueDate,
    s.needsCheck ? 1 : 0,
    s.checkReason,
    id
  )
}

export function insertInstallments(
  db: Db,
  agreementId: number,
  dueDates: string[],
  amountPaise: number
): number[] {
  const stmt = db.prepare(
    'INSERT INTO installments (agreement_id, seq, due_date, amount_paise) VALUES (?, ?, ?, ?)'
  )
  return dueDates.map((d, i) =>
    Number(stmt.run(agreementId, i + 1, d, amountPaise).lastInsertRowid)
  )
}

export function insertPayment(
  db: Db,
  installmentId: number,
  amountPaise: number,
  receivedOn: string | null,
  source: PaymentSource
): number {
  const r = db
    .prepare(
      'INSERT INTO payments (installment_id, amount_paise, received_on, source) VALUES (?, ?, ?, ?)'
    )
    .run(installmentId, amountPaise, receivedOn, source)
  return Number(r.lastInsertRowid)
}

export function getAgreement(db: Db, id: number): Agreement | undefined {
  return db.prepare(`SELECT ${AGREEMENT_COLUMNS} FROM agreements WHERE id = ?`).get(id) as
    Agreement | undefined
}

export function countInstallments(db: Db, agreementId: number): number {
  const r = db
    .prepare('SELECT count(*) AS n FROM installments WHERE agreement_id = ?')
    .get(agreementId) as { n: number }
  return r.n
}

type InstallmentRow = Omit<InstallmentView, 'status'> & { agreementId: number }

export function getInstallments(db: Db, agreementIds: number[]): InstallmentRow[] {
  if (!agreementIds.length) return []
  return db
    .prepare(
      `SELECT i.id, i.agreement_id AS agreementId, i.seq, i.due_date AS dueDate, i.amount_paise AS amountPaise,
              p.id AS paymentId, p.source AS paidSource, p.received_on AS receivedOn
       FROM installments i
       LEFT JOIN payments p ON p.installment_id = i.id AND p.undone_at IS NULL
       WHERE i.agreement_id IN (SELECT value FROM json_each(?))
       ORDER BY i.agreement_id, i.seq`
    )
    .all(JSON.stringify(agreementIds)) as InstallmentRow[]
}

export function getCustomerAgreements(db: Db, customerId: number, today: string): AgreementView[] {
  const list = db
    .prepare(
      `SELECT ${AGREEMENT_COLUMNS} FROM agreements WHERE customer_id = ? ORDER BY start_date`
    )
    .all(customerId) as Agreement[]
  const inst = getInstallments(
    db,
    list.map((a) => a.id)
  )
  return list.map((a) => ({
    ...a,
    history: paymentHistory(db, a.id),
    installments: inst
      .filter((i) => i.agreementId === a.id)
      .map(({ agreementId, ...i }) => ({
        ...i,
        status: emiStatus(i.dueDate, i.paidSource, today)
      }))
  }))
}
