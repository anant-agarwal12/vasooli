import type { DatabaseSync } from 'node:sqlite'

/**
 * Each entry is one migration. Never edit or reorder an entry once it has shipped:
 * add a new one at the end. The database's `user_version` records how many have run.
 */
export const migrations: string[] = [
  // 1: app settings
  `CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`
]

export function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let i = row.user_version; i < migrations.length; i++) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migrations[i])
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw new Error(`Database update ${i + 1} failed: ${(e as Error).message}`, { cause: e })
    }
  }
}
