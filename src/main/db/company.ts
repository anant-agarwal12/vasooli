import type { Db } from './connection'
import type { Company } from '../../shared/schemas'

export function getCompany(db: Db): Company {
  return db
    .prepare(
      `SELECT name, phone, address, grievance_name AS grievanceName, grievance_phone AS grievancePhone,
              grievance_email AS grievanceEmail, grievance_address AS grievanceAddress
       FROM companies WHERE id = 1`
    )
    .get() as Company
}

export function saveCompany(db: Db, c: Company): void {
  db.prepare(
    `UPDATE companies SET name = ?, phone = ?, address = ?, grievance_name = ?, grievance_phone = ?,
            grievance_email = ?, grievance_address = ? WHERE id = 1`
  ).run(
    c.name,
    c.phone,
    c.address,
    c.grievanceName,
    c.grievancePhone,
    c.grievanceEmail,
    c.grievanceAddress
  )
}
