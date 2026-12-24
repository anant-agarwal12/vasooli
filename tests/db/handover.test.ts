import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as XLSX from 'xlsx'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb } from '../../src/main/db/connection'
import { autoMatch } from '../../src/core/columns'
import { confirmImport, readSheet } from '../../src/main/services/import'
import { thisMonth } from '../../src/main/services/thisMonth'
import { listCustomers } from '../../src/main/db/customers'
import { checkBackup, dailyBackup, safeBackupName } from '../../src/main/services/backup'
import { listMessages, messagesSheet, monthSheet } from '../../src/main/services/messages'
import { planToday } from '../../src/main/services/scheduler'
import { simulateSender } from '../../src/main/senders/simulate'

let dir: string | null = null
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = null
})

describe('backup (X3)', () => {
  it('keeps the last 14 daily copies and refuses a damaged file', () => {
    const d = mkdtempSync(join(tmpdir(), 'emi-backup-'))
    dir = d
    const db = openDb(':memory:')
    for (let n = 1; n <= 16; n++) dailyBackup(db, d, `2027-01-${String(n).padStart(2, '0')}`)
    const files = readdirSync(d).sort()
    expect(files).toHaveLength(14)
    expect(files[0]).toBe('vasooli-2027-01-03.db')
    expect(() => checkBackup(join(d, files[13]))).not.toThrow()
    writeFileSync(join(d, 'junk.db'), 'not a database')
    expect(() => checkBackup(join(d, 'junk.db'))).toThrow(/damaged/)
    expect(safeBackupName('../vasooli.db')).toBe(false)
    expect(safeBackupName('vasooli-2027-01-03.db')).toBe(true)
  })
})

describe('5,000 agreements (X5) and Excel export (X2)', () => {
  it('stays quick, and exports with real dates and numbers', () => {
    const db = openDb(':memory:')
    const sheet = readSheet(readFileSync('tests/fixtures/big.xlsx'), 'big.xlsx')
    confirmImport(db, sheet, autoMatch(sheet.headers), '2027-02-05')

    let t = Date.now()
    const rows = thisMonth(db, '2027-02-05')
    listCustomers(db, '')
    expect(Date.now() - t).toBeLessThan(2000)

    t = Date.now()
    planToday({
      db,
      now: () => new Date('2027-02-05T05:00:00Z'),
      getSender: (_m, ch) => simulateSender(ch)
    })
    expect(Date.now() - t).toBeLessThan(10000)

    // Real bytes, which file writes and web downloads both need
    expect(monthSheet(rows)).toBeInstanceOf(Uint8Array)
    expect(Buffer.from(monthSheet(rows)).subarray(0, 2).toString()).toBe('PK')
    const month = XLSX.read(monthSheet(rows), { type: 'array', cellDates: true })
    const cells = XLSX.utils.sheet_to_json<unknown[]>(month.Sheets['This month'], { header: 1 })
    expect(cells.length).toBeGreaterThan(1)
    expect(cells[1][3]).toBeInstanceOf(Date)
    expect(typeof cells[1][4]).toBe('number')

    const log = XLSX.read(messagesSheet(listMessages(db, { date: '', status: '', q: '' })), {
      type: 'array',
      cellDates: true
    })
    const logCells = XLSX.utils.sheet_to_json<unknown[]>(log.Sheets['Messages'], { header: 1 })
    expect(logCells[0][0]).toBe('Date')
  })
})
