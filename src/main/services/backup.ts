import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from '../db/connection'

// Daily copy of the database, keeping the last 14 (X3).

const DAILY = /^vasooli-\d{4}-\d{2}-\d{2}\.db$/
const KEEP = 14

export type BackupFile = { name: string; size: number; modified: string }

export function backupNow(db: Db, dir: string, name: string): string {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, name)
  if (existsSync(path)) unlinkSync(path)
  db.prepare('VACUUM INTO ?').run(path)
  return path
}

/** Makes today's backup if it is missing, and removes daily copies beyond the last 14. */
export function dailyBackup(db: Db, dir: string, today: string): boolean {
  const name = `vasooli-${today}.db`
  const made = !existsSync(join(dir, name))
  if (made) backupNow(db, dir, name)
  const daily = readdirSync(dir)
    .filter((f) => DAILY.test(f))
    .sort()
    .reverse()
  for (const old of daily.slice(KEEP)) unlinkSync(join(dir, old))
  return made
}

export function listBackups(dir: string): BackupFile[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.db'))
    .map((name) => {
      const s = statSync(join(dir, name))
      return { name, size: s.size, modified: s.mtime.toISOString() }
    })
    .sort((a, b) => b.modified.localeCompare(a.modified))
}

/** Throws in plain words if the file is not a good backup of this app. */
export function checkBackup(path: string): void {
  let b: DatabaseSync | null = null
  try {
    b = new DatabaseSync(path, { readOnly: true })
    const ok = b.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
    const version = (b.prepare('PRAGMA user_version').get() as { user_version: number })
      .user_version
    const messages = b.prepare("SELECT 1 FROM sqlite_master WHERE name = 'messages'").get()
    if (ok.integrity_check !== 'ok' || version < 1 || !messages) throw new Error('bad')
  } catch {
    throw new Error('This backup file is damaged or is not from this app')
  } finally {
    b?.close()
  }
}

/** Only plain file names from the backup folder, never a path. */
export const safeBackupName = (name: string): boolean =>
  /^[\w.-]+\.db$/.test(name) && !name.includes('..')
