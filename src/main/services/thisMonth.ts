import type { Db } from '../db/connection'
import { emiStatus, type PaymentSource } from '../../core/status'
import type { MonthRow } from '../../shared/types'

/**
 * The main screen: every agreement with an EMI this month or an older one still unpaid (P1, P2).
 * Assumed-paid EMIs from before the app are not shown as pending.
 */
export function thisMonth(db: Db, today: string): MonthRow[] {
  const month = today.slice(0, 7)
  const rows = db
    .prepare(
      `SELECT a.id AS agreementId, c.id AS customerId, c.name, c.mobile, c.paused,
              coalesce(a.vehicle_no, a.asset_type) AS asset,
              i.id AS installmentId, i.due_date AS dueDate, i.amount_paise AS amountPaise,
              p.id AS paymentId, p.source, p.received_on AS receivedOn
       FROM installments i
       JOIN agreements a ON a.id = i.agreement_id
       JOIN customers c ON c.id = a.customer_id
       LEFT JOIN payments p ON p.installment_id = i.id AND p.undone_at IS NULL
       WHERE a.status = 'active' AND a.needs_check = 0
         AND (substr(i.due_date, 1, 7) = ? OR (i.due_date < ? AND p.id IS NULL))
       ORDER BY c.name COLLATE NOCASE, a.id, i.due_date`
    )
    .all(month, `${month}-01`) as {
    agreementId: number
    customerId: number
    name: string
    mobile: string
    paused: number
    asset: string
    installmentId: number
    dueDate: string
    amountPaise: number
    paymentId: number | null
    source: PaymentSource | null
    receivedOn: string | null
  }[]
  const out = new Map<number, MonthRow>()
  for (const r of rows) {
    let row = out.get(r.agreementId)
    if (!row) {
      row = {
        agreementId: r.agreementId,
        customerId: r.customerId,
        name: r.name,
        mobile: r.mobile,
        asset: r.asset,
        paused: r.paused,
        emis: []
      }
      out.set(r.agreementId, row)
    }
    row.emis.push({
      installmentId: r.installmentId,
      dueDate: r.dueDate,
      amountPaise: r.amountPaise,
      status: emiStatus(r.dueDate, r.source, today),
      paymentId: r.paymentId,
      paidSource: r.source,
      receivedOn: r.receivedOn
    })
  }
  return [...out.values()]
}
