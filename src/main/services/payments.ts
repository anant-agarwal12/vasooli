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

/**
 * Cancels a queued message. When `freeMarks` is true its reminder marks are removed too, so the
 * engine decides afresh (for example after the 7 pm cut-off). Use it only when the reason is
 * something the engine also sees, or the same message would be planned again at once.
 * Only queued messages are touched: anything that may have reached the provider keeps its marks.
 */
export function cancelQueued(db: Db, messageId: number, why: string, freeMarks: boolean): boolean {
  const r = db
    .prepare(
      `UPDATE messages SET status = 'cancelled', error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND status = 'queued'`
    )
    .run(why, messageId)
  if (r.changes === 1 && freeMarks)
    db.prepare('DELETE FROM reminder_marks WHERE message_id = ?').run(messageId)
  return r.changes === 1
}

/** Stops every queued message about this EMI (P3), including overdue messages that cover it. */
export function cancelWaiting(db: Db, installmentId: number, why: string): void {
  const ids = db
    .prepare(
      `SELECT id FROM messages WHERE status = 'queued'
         AND EXISTS (SELECT 1 FROM json_each(messages.installment_ids) WHERE value = ?)`
    )
    .all(installmentId) as { id: number }[]
  for (const m of ids) cancelQueued(db, m.id, why, true)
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
