import { useState } from 'react'
import { call } from '../api'
import { Status } from '../ui'
import { day, phone, rs, useLoad } from '../util'
import { EmiAction } from './EmiAction'
import type { MonthRow } from '../../../shared/types'

const FILTERS = ['All', 'Pending', 'Overdue', 'Received'] as const
type Filter = (typeof FILTERS)[number]

const pending = (r: MonthRow): boolean =>
  r.emis.some((e) => ['upcoming', 'due_today', 'overdue'].includes(e.status))
const overdue = (r: MonthRow): boolean => r.emis.some((e) => e.status === 'overdue')
type Emi = MonthRow['emis'][number]
const OPEN = ['upcoming', 'due_today', 'overdue']
// Which EMIs each tab's amount adds up: everything due, still to come in, late, or in.
const counts: Record<Filter, (e: Emi) => boolean> = {
  All: () => true,
  Pending: (e) => OPEN.includes(e.status),
  Overdue: (e) => e.status === 'overdue',
  Received: (e) => !OPEN.includes(e.status)
}
const matches: Record<Filter, (r: MonthRow) => boolean> = {
  All: () => true,
  Pending: pending,
  Overdue: overdue,
  Received: (r) => !pending(r)
}

export function ThisMonth(props: {
  open: (customerId: number) => void
  go: (page: 'Customers' | 'Import') => void
}): React.JSX.Element {
  const { open } = props
  const [data] = useLoad(() => call('month.list'), [])
  const [filter, setFilter] = useState<Filter>('Pending')
  const [q, setQ] = useState('')
  if (!data) return <p className="muted">Loading…</p>

  const term = q.trim().toLowerCase()
  const rows = data.rows.filter(
    (r) =>
      matches[filter](r) &&
      (!term ||
        r.name.toLowerCase().includes(term) ||
        r.asset.toLowerCase().includes(term) ||
        r.mobile.includes(term))
  )

  return (
    <div className="ledger">
      <div className="tabs flat money">
        {FILTERS.map((f) => {
          const paise = data.rows
            .flatMap((r) => r.emis)
            .filter(counts[f])
            .reduce((t, e) => t + e.amountPaise, 0)
          return (
            <button
              key={f}
              className={`tab ${f.toLowerCase()}${f === filter ? ' on' : ''}`}
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
            >
              <span>
                {f} {data.rows.filter(matches[f]).length}
              </span>
              <strong>{rs(paise)}</strong>
            </button>
          )
        })}
      </div>
      <div className="bar">
        <input
          className="search"
          placeholder="Find a name or vehicle…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button onClick={() => void call('month.export')}>Export to Excel</button>
      </div>

      {data.rows.length === 0 && (
        <section className="empty">
          <h2>No EMIs due this month yet</h2>
          <p className="muted">
            Bring in your customers from Excel, or add one by hand. Their EMIs show here each month,
            with reminders going out on their own.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => props.go('Import')}>
              Import from Excel
            </button>
            <button onClick={() => props.go('Customers')}>Add a customer</button>
          </div>
        </section>
      )}
      {data.rows.length > 0 && rows.length === 0 && (
        <p className="muted none">
          {term ? `Nobody matches "${q.trim()}".` : `No ${filter.toLowerCase()} EMIs this month.`}
        </p>
      )}
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Asset</th>
              <th>Due date</th>
              <th className="num">Amount</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.flatMap((r) =>
              r.emis.map((e, i) => (
                <tr key={e.installmentId} className={i > 0 ? 'cont' : ''}>
                  <td>
                    {i === 0 && (
                      <>
                        <button className="link strong" onClick={() => open(r.customerId)}>
                          {r.name}
                        </button>
                        <div className="muted small">
                          {phone(r.mobile)}
                          {r.paused ? ' · reminders paused' : ''}
                        </div>
                      </>
                    )}
                  </td>
                  <td>{i === 0 && r.asset}</td>
                  <td>{day(e.dueDate)}</td>
                  <td className={`amt ${e.status}`}>{rs(e.amountPaise)}</td>
                  <td>
                    <Status status={e.status} />
                  </td>
                  <td>
                    <EmiAction emi={e} today={data.today} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}
