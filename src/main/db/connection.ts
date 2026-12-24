import { DatabaseSync } from 'node:sqlite'
import { migrate } from './migrations'

export type Db = DatabaseSync

/** Opens (or creates) the database at `path` and brings it up to the latest migration. Use ':memory:' in tests. */
export function openDb(path: string): Db {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;')
  migrate(db)
  return db
}

/** Runs `fn` in one transaction. Rolls back and rethrows on any error. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
