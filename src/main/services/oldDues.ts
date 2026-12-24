import { tx, type Db } from '../db/connection'
import { audit } from '../db/settings'
import type { OldDue } from '../../shared/types'

/** Agreements with "Assumed paid" EMIs that staff have not checked yet, most recent due date first (I6). */
export function listOldDues(db: Db): OldDue[] {
  return db
    .prepare(
      `SELECT a.id AS agreementId, c.id AS customerId, c.name, c.mobile,
              coalesce(a.vehicle_no, a.asset_type) AS asset, a.emi_paise AS emiPaise,
              count(p.id) AS assumedCount, max(i.due_date) AS latestDue
       FROM agreements a
       JOIN customers c ON c.id = a.customer_id
       JOIN installments i ON i.agreement_id = a.id
       JOIN payments p ON p.installment_id = i.id AND p.undone_at IS NULL AND p.source = 'assumed'
       WHERE a.dues_checked = 0
       GROUP BY a.id
       ORDER BY latestDue DESC, c.name`
    )
    .all() as OldDue[]
}

/**
 * The customer is `behind` EMIs behind: the latest that many assumed payments are undone,
 * the rest stay assumed paid. The agreement leaves the list.
 */
export function markBehind(db: Db, agreementId: number, behind: number, now: Date): void {
  tx(db, () => {
    const assumed = db
      .prepare(
        `SELECT p.id FROM payments p JOIN installments i ON i.id = p.installment_id
         WHERE i.agreement_id = ? AND p.source = 'assumed' AND p.undone_at IS NULL
         ORDER BY i.seq DESC`
      )
      .all(agreementId) as { id: number }[]
    if (behind > assumed.length) {
      throw new Error(`Only ${assumed.length} EMIs are assumed paid on this agreement`)
    }
    const undo = db.prepare(
      "UPDATE payments SET undone_at = ?, undo_reason = 'marked as behind' WHERE id = ?"
    )
    for (const p of assumed.slice(0, behind)) undo.run(now.toISOString(), p.id)
    db.prepare('UPDATE agreements SET dues_checked = 1 WHERE id = ?').run(agreementId)
    audit(db, 'marked_behind', JSON.stringify({ agreementId, behind }))
  })
}
