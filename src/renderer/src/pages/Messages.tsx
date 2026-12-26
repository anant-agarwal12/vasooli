import { useState } from 'react'
import { call } from '../api'
import { MessageTable } from './MessageTable'
import { useLoad } from '../util'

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
