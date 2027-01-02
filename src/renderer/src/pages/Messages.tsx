import { useState } from 'react'
import { call } from '../api'
import { MessageTable } from './MessageTable'
import { useLoad } from '../util'
import { Flash, Icon } from '../ui'
import { useFlash } from '../feedback'

/** Sends today's reminders at once, instead of waiting for the daily time. */
export function SendNow(props: { compact?: boolean }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [done, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  const go = (): void => {
    setBusy(true)
    setError(null)
    call('sending.now')
      .then((r) => {
        const word = r.mode === 'simulate' ? 'simulated' : 'sent'
        flash(r.sent === 0 ? 'Nothing new to send today' : `${r.sent} ${word}`)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <span className={props.compact ? 'sendnow compact' : 'sendnow'}>
      <button className={props.compact ? 'link strong' : 'primary'} disabled={busy} onClick={go}>
        {!props.compact && <Icon name="send" />}
        {busy ? 'Sending…' : props.compact ? 'Send now' : "Send today's reminders now"}
      </button>
      <Flash text={done} />
      {error && (
        <span className="bad-text" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}

const STATUSES = [
  ['', 'Any result'],
  ['queued', 'Waiting'],
  ['sent', 'Sent'],
  ['delivered', 'Delivered'],
  ['read', 'Read'],
  ['simulated', 'Simulated'],
  ['failed', 'Failed'],
  ['check_needed', 'Needs checking'],
  ['cancelled', 'Not sent']
]

export function Messages(): React.JSX.Element {
  const [info] = useLoad(() => call('app.info'), [])
  const [date, setDate] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const shownDate = date ?? info?.today ?? ''
  const [rows] = useLoad(
    () => call('messages.list', { date: shownDate, status, q }),
    [shownDate, status, q]
  )

  return (
    <>
      {info && (
        <section className="card sendcard">
          <div>
            <h2>Today&apos;s reminders</h2>
            <p className="muted">
              They go by themselves every day at {info.sendTime}, between 8 am and 7 pm.{' '}
              {info.mode === 'simulate'
                ? 'In Simulate mode nothing really goes out, so you can send now at any hour.'
                : 'To send them at once, press Send now.'}
            </p>
          </div>
          <SendNow />
        </section>
      )}
      <div className="bar">
        <input
          type="date"
          className="date"
          value={shownDate}
          onChange={(e) => setDate(e.target.value)}
        />
        <button onClick={() => setDate('')}>All days</button>
        <select className="auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input
          className="search"
          placeholder="Find a name or mobile…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button onClick={() => void call('messages.export', { date: shownDate, status, q })}>
          Export to Excel
        </button>
      </div>
      <p className="muted small">Entries can never be edited or deleted.</p>
      {rows && rows.length === 0 && <p className="muted">No messages.</p>}
      {rows && rows.length > 0 && <MessageTable rows={rows} today={info?.today ?? ''} />}
    </>
  )
}
