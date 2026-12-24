import * as XLSX from 'xlsx'
import type { Db } from '../db/connection'
import { formatDate } from '../../core/dates'
import { showMobile } from '../../core/mobile'
import type { MessageRow, MonthRow } from '../../shared/types'
import { STATUS_LABEL } from '../../core/status'

const COLUMNS = `m.id, a.customer_id AS customerId, m.recipient_name AS name, m.mobile, m.kind, m.channel,
  m.sender_id AS senderId, m.body, m.status, m.error, m.for_date AS forDate,
  m.created_at AS createdAt, m.sent_at AS sentAt, m.attempts`

export function listMessages(db: Db, f: { date: string; status: string; q: string }): MessageRow[] {
  const term = f.q.trim()
  const digits = term.replace(/\D/g, '')
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM messages m LEFT JOIN agreements a ON a.id = m.agreement_id
       WHERE (? = '' OR m.for_date = ?) AND (? = '' OR m.status = ?)
         AND (? = '' OR m.recipient_name LIKE '%' || ? || '%' OR (? <> '' AND m.mobile LIKE '%' || ? || '%'))
       ORDER BY m.id DESC LIMIT 5000`
    )
    .all(f.date, f.date, f.status, f.status, term, term, digits, digits) as MessageRow[]
}

export function customerMessages(db: Db, customerId: number): MessageRow[] {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM messages m JOIN agreements a ON a.id = m.agreement_id
       WHERE a.customer_id = ? ORDER BY m.id DESC LIMIT 50`
    )
    .all(customerId) as MessageRow[]
}

const RESULT: Record<string, string> = {
  queued: 'Waiting',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  cancelled: 'Not sent',
  simulated: 'Simulated',
  check_needed: 'Needs checking'
}
const KIND: Record<string, string> = {
  upcoming: 'Before due date',
  due_today: 'Due today',
  overdue: 'Overdue',
  test: 'Test'
}

/** Excel cells: real dates and numbers, so Excel can sort and add them (X2). */
const asDate = (ymd: string | null): Date | string => (ymd ? new Date(`${ymd}T00:00:00Z`) : '')

function book(name: string, rows: unknown[][]): Uint8Array {
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true, dateNF: 'dd-mmm-yyyy' })
  XLSX.utils.book_append_sheet(wb, ws, name)
  return new Uint8Array(
    XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', cellDates: true }) as Buffer
  )
}

export function messagesSheet(rows: MessageRow[]): Uint8Array {
  return book('Messages', [
    [
      'Date',
      'Time',
      'Customer',
      'Mobile',
      'Channel',
      'Reminder',
      'Sent through',
      'Message',
      'Result',
      'Note'
    ],
    ...rows.map((m) => [
      asDate(m.forDate),
      m.sentAt ? new Date(m.sentAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
      m.name,
      showMobile(m.mobile),
      m.channel === 'whatsapp' ? 'WhatsApp' : 'SMS',
      KIND[m.kind] ?? m.kind,
      m.senderId ?? '',
      m.body,
      RESULT[m.status] ?? m.status,
      m.error ?? ''
    ])
  ])
}

export function monthSheet(rows: MonthRow[]): Uint8Array {
  const out: unknown[][] = [
    ['Customer', 'Mobile', 'Asset', 'Due date', 'EMI (Rs)', 'Status', 'Received on']
  ]
  for (const r of rows) {
    for (const e of r.emis) {
      out.push([
        r.name,
        showMobile(r.mobile),
        r.asset,
        asDate(e.dueDate),
        e.amountPaise / 100, // rupees for Excel only; the app keeps whole paise
        STATUS_LABEL[e.status],
        e.receivedOn ? asDate(e.receivedOn) : ''
      ])
    }
  }
  return book('This month', out)
}

export const exportName = (what: string, today: string): string =>
  `${what}-${formatDate(today).replace(/ /g, '-')}.xlsx`
