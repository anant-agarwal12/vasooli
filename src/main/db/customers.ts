import type { Db } from './connection'
import type { Customer, CustomerRow } from '../../shared/types'

const COLUMNS = `id, name, mobile, alt_mobile AS altMobile, address, notes, paused`

/** Search by name, mobile or vehicle number (C3). Empty search lists everyone. */
export function listCustomers(db: Db, q: string, limit = 300): CustomerRow[] {
  const term = q.trim()
  const digits = term.replace(/\D/g, '')
  const vehicle = term.toUpperCase().replace(/[\s-]/g, '')
  return db
    .prepare(
      `SELECT c.id, c.name, c.mobile, c.paused,
              group_concat(DISTINCT a.vehicle_no) AS vehicles,
              count(DISTINCT a.id) AS agreements
       FROM customers c LEFT JOIN agreements a ON a.customer_id = c.id
       WHERE ? = ''
          OR c.name LIKE '%' || ? || '%'
          OR (? <> '' AND c.mobile LIKE '%' || ? || '%')
          OR a.vehicle_no LIKE '%' || ? || '%'
          OR a.agreement_no LIKE '%' || ? || '%'
       GROUP BY c.id
       ORDER BY c.name COLLATE NOCASE
       LIMIT ?`
    )
    .all(term, term, digits, digits, vehicle, term, limit) as CustomerRow[]
}

export function getCustomer(db: Db, id: number): Customer | undefined {
  return db.prepare(`SELECT ${COLUMNS} FROM customers WHERE id = ?`).get(id) as Customer | undefined
}

export type NewCustomer = Omit<Customer, 'id' | 'paused'>

export function insertCustomer(db: Db, c: NewCustomer): number {
  const r = db
    .prepare(
      `INSERT INTO customers (company_id, name, mobile, alt_mobile, address, notes)
       VALUES (1, ?, ?, ?, ?, ?)`
    )
    .run(c.name, c.mobile, c.altMobile, c.address, c.notes)
  return Number(r.lastInsertRowid)
}

export function updateCustomer(db: Db, id: number, c: NewCustomer): void {
  db.prepare(
    `UPDATE customers SET name = ?, mobile = ?, alt_mobile = ?, address = ?, notes = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  ).run(c.name, c.mobile, c.altMobile, c.address, c.notes, id)
}

export function setPaused(db: Db, id: number, paused: boolean): void {
  db.prepare('UPDATE customers SET paused = ? WHERE id = ?').run(paused ? 1 : 0, id)
}
