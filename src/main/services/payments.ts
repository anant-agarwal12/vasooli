import { tx, type Db } from '../db/connection'
import { audit } from '../db/settings'
import type { PaymentEvent } from '../../shared/types'

/**
 * Staff tick "Received" for one EMI (P1). Saves the full EMI amount. Any reminder still waiting
 * for this EMI is cancelled at once (P3). The app never calls this by itself (P5).
 */
export function tickReceived(db: Db, installmentId: number, receivedOn: string): number {
  return tx(db, () => {
    const inst = db
      .prepare('SELECT amount_paise AS amount FROM installments WHERE id = ?')
      .get(installmentId) as { amount: number } | undefined
    if (!inst) throw new Error('EMI not found')
    const active = db
      .prepare('SELECT source FROM payments WHERE installment_id = ? AND undone_at IS NULL')
      .get(installmentId) as { source: string } | undefined
    if (active) {
      throw new Error(
        active.source === 'assumed'
          ? 'This EMI is already assumed paid'
          : 'This EMI is already received'
      )
    }
    const r = db
      .prepare(
        "INSERT INTO payments (installment_id, amount_paise, received_on, source) VALUES (?, ?, ?, 'staff')"
      )
      .run(installmentId, inst.amount, receivedOn)
    cancelWaiting(db, installmentId, 'EMI received')
    audit(db, 'tick', JSON.stringify({ installmentId, receivedOn }))
    return Number(r.lastInsertRowid)
  })
}

/** Undo a wrong tick with a reason (P4). The payment stays in the history; reminders start again. */
export function undoPayment(db: Db, paymentId: number, reason: string, now: Date): void {
  if (!reason.trim()) throw new Error('Reason: please say why this is being undone')
  tx(db, () => {
    const r = db
      .prepare(
        'UPDATE payments SET undone_at = ?, undo_reason = ? WHERE id = ? AND undone_at IS NULL'
      )
      .run(now.toISOString(), reason.trim(), paymentId)
    if (r.changes !== 1) throw new Error('This payment was already undone')
    audit(db, 'undo_payment', JSON.stringify({ paymentId, reason: reason.trim() }))
  })
}

/** Cancels queued messages about this EMI. A message already being sent is left to the send-time check. */
export function cancelWaiting(db: Db, installmentId: number, why: string): void {
  db.prepare(
    `UPDATE messages SET status = 'cancelled', error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE status = 'queued' AND id IN (SELECT message_id FROM reminder_marks WHERE installment_id = ?)`
  ).run(why, installmentId)
}

export function paymentHistory(db: Db, agreementId: number): PaymentEvent[] {
  return db
    .prepare(
      `SELECT p.id, p.installment_id AS installmentId, i.seq, i.due_date AS dueDate, p.amount_paise AS amountPaise,
              p.source, p.received_on AS receivedOn, p.created_at AS createdAt, p.undone_at AS undoneAt,
              p.undo_reason AS undoReason
       FROM payments p JOIN installments i ON i.id = p.installment_id
       WHERE i.agreement_id = ? AND (p.source <> 'assumed' OR p.undone_at IS NOT NULL)
       ORDER BY p.created_at DESC, p.id DESC`
    )
    .all(agreementId) as PaymentEvent[]
}
