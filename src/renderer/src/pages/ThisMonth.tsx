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
const matches: Record<Filter, (r: MonthRow) => boolean> = {
  All: () => true,
  Pending: pending,
  Overdue: overdue,
  Received: (r) => !pending(r)
}

export function ThisMonth({ open }: { open: (customerId: number) => void }): React.JSX.Element {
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
    <>
      <div className="bar">
        <div className="tabs flat">
          {FILTERS.map((f) => (
            <button
              key={f}
              className={f === filter ? 'tab on' : 'tab'}
              onClick={() => setFilter(f)}
            >
              {f} {data.rows.filter(matches[f]).length}
            </button>
          ))}
        </div>
        <input
          className="search"
          placeholder="Find a name or vehicle"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button onClick={() => void call('month.export')}>Export to Excel</button>
      </div>

      {data.rows.length === 0 && (
        <p className="muted">No EMIs this month. Add customers or import a sheet.</p>
      )}
      {data.rows.length > 0 && rows.length === 0 && <p className="muted">Nothing here.</p>}
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Asset</th>
              <th>Due date</th>
              <th>Amount</th>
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
                  <td>{rs(e.amountPaise)}</td>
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
    </>
  )
}
