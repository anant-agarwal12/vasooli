import { useState } from 'react'
import { call } from '../api'
import { confirmDialog } from '../feedback'
import { day, phone } from '../util'
import type { MessageRow, MessageStatus } from '../../../shared/types'

const RESULT: Record<MessageStatus, string> = {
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
const KIND = {
  upcoming: 'Before due date',
  due_today: 'Due today',
  overdue: 'Overdue',
  test: 'Test'
}
const CHANNEL = { whatsapp: 'WhatsApp', sms: 'SMS' }
const SENDER: Record<string, string> = {
  simulate: 'simulated',
  'fast2sms-sms-q': 'Fast2SMS test route',
  'fast2sms-sms-dlt': 'Fast2SMS',
  'fast2sms-whatsapp': 'Fast2SMS',
  'meta-whatsapp': 'Meta test number'
}

const time = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata'
      })
    : ''

function Actions({ m, today }: { m: MessageRow; today: string }): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null)
  const fail = (e: Error): void => setError(e.message)
  if (m.forDate !== today || !['failed', 'check_needed'].includes(m.status)) return null
  return (
    <div className="actions tight">
      <button
        onClick={() =>
          void confirmDialog({
            title: 'Send this message again?',
            text:
              m.status === 'check_needed'
                ? 'It may already have reached the customer. Check with them first, so they do not get it twice.'
                : 'The same message goes to the customer once more.',
            confirm: 'Send again'
          }).then((ok) => {
            if (ok) call('messages.retry', { id: m.id }).catch(fail)
          })
        }
      >
        Send again
      </button>
      {m.status === 'check_needed' && (
        <button onClick={() => call('messages.markSent', { id: m.id }).catch(fail)}>
          It went out
        </button>
      )}
      {error && <span className="bad-text small">{error}</span>}
    </div>
  )
}

/** The message log (X1): who, when, channel, sender, wording and result. */
export function MessageTable({
  rows,
  today
}: {
  rows: MessageRow[]
  today: string
}): React.JSX.Element {
  return (
    <table className="log">
      <thead>
        <tr>
          <th>When</th>
          <th>To</th>
          <th>How</th>
          <th>Message</th>
          <th>Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.id}>
            <td className="nowrap">
              {day(m.forDate)}
              <div className="muted small">{time(m.sentAt ?? m.createdAt)}</div>
            </td>
            <td>
              {m.name}
              <div className="muted small">{phone(m.mobile)}</div>
            </td>
            <td className="nowrap">
              {CHANNEL[m.channel]}
              <div className="muted small">
                {KIND[m.kind]}
                {m.senderId ? ` · ${SENDER[m.senderId] ?? m.senderId}` : ''}
              </div>
            </td>
            <td className="body">{m.body}</td>
            <td>
              <span className={`pill msg-${m.status}`}>{RESULT[m.status]}</span>
              {m.error && <div className="muted small">{m.error}</div>}
              <Actions m={m} today={today} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
