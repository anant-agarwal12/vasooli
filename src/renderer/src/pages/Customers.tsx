import { useState } from 'react'
import { call } from '../api'
import { phone, useLoad } from '../util'
import { CustomerForm } from './CustomerForm'

export function Customers({ open }: { open: (id: number) => void }): React.JSX.Element {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [rows] = useLoad(() => call('customers.list', { q }), [q])

  if (adding) {
    return (
      <CustomerForm
        onSaved={(id) => {
          setAdding(false)
          open(id)
        }}
        onCancel={() => setAdding(false)}
      />
    )
  }

  return (
    <>
      <div className="bar">
        <input
          className="search"
          autoFocus
          placeholder="Search by name, mobile or vehicle number…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="primary" onClick={() => setAdding(true)}>
          Add customer
        </button>
      </div>
      {rows && rows.length === 0 && (
        <p className="muted">
          {q ? 'No one matches this search.' : 'No customers yet. Add one or import a sheet.'}
        </p>
      )}
      {rows && rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Mobile</th>
              <th>Vehicle</th>
              <th>Agreements</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="click" onClick={() => open(r.id)}>
                <td>{r.name}</td>
                <td>{phone(r.mobile)}</td>
                <td>{r.vehicles?.replace(/,/g, ', ')}</td>
                <td>{r.agreements}</td>
                <td>{r.paused ? <span className="pill paused">Reminders paused</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
