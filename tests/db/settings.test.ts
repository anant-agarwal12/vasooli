import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb } from '../../src/main/db/connection'
import { migrations } from '../../src/main/db/migrations'
import { getSetting, setSetting } from '../../src/main/db/settings'

let dir: string | null = null
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = null
})

describe('database', () => {
  it('runs every migration on a new database', () => {
    const db = openDb(':memory:')
    const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
    expect(row.user_version).toBe(migrations.length)
  })

  it('a setting survives closing and reopening the database', () => {
    dir = mkdtempSync(join(tmpdir(), 'emi-test-'))
    const path = join(dir, 'app.db')
    const first = openDb(path)
    setSetting(first, 'company_name', 'Test Finance')
    first.close()

    const second = openDb(path)
    expect(getSetting(second, 'company_name')).toBe('Test Finance')
    expect(getSetting(second, 'missing')).toBeNull()
    second.close()
  })

  it('running migrations twice changes nothing', () => {
    dir = mkdtempSync(join(tmpdir(), 'emi-test-'))
    const path = join(dir, 'app.db')
    openDb(path).close()
    const db = openDb(path)
    const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
    expect(row.user_version).toBe(migrations.length)
    db.close()
  })
})
