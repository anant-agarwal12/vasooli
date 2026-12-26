import { useState } from 'react'
import { call } from '../api'
import { Icon, Status } from '../ui'
import { day, phone, rs, useLoad } from '../util'
import { CustomerForm } from './CustomerForm'
import { AgreementForm } from './AgreementForm'
import { EmiAction } from './EmiAction'
import { MessageTable } from './MessageTable'
import type { AgreementView } from '../../../shared/types'

export function CustomerPage({
  id,
  back,
  status
}: {
  id: number
  back: () => void
  status?: React.ReactNode
}): React.JSX.Element {
  const [data, reload, error] = useLoad(() => call('customers.get', { id }), [id])
  const [editing, setEditing] = useState<'customer' | 'new' | AgreementView | null>(null)

  if (error) return <p className="error">{error}</p>
  if (!data) return <p className="muted">Loading…</p>
  const { customer: c, agreements } = data
  const done = (): void => {
    setEditing(null)
    reload()
  }

  if (editing === 'customer') return <CustomerForm customer={c} onSaved={done} onCancel={done} />
  if (editing === 'new') return <AgreementForm customerId={c.id} onDone={done} />
  if (editing) return <AgreementForm customerId={c.id} agreement={editing} onDone={done} />

  return (
    <>
      <button className="link back" onClick={back}>
        <Icon name="back" />
        All customers
      </button>
      <div className="head">
        <div>
          <h1>{c.name}</h1>
          <p className="muted">
            {phone(c.mobile)}
            {c.altMobile && ` · ${phone(c.altMobile)}`}
            {c.address && ` · ${c.address}`}
          </p>
          {c.notes && <p className="muted">{c.notes}</p>}
        </div>
        <div className="actions">
          <button onClick={() => setEditing('customer')}>Edit</button>
          <button
            onClick={() => call('customers.pause', { id: c.id, paused: !c.paused }).then(reload)}
          >
            {c.paused ? 'Resume reminders' : 'Pause reminders'}
          </button>
        </div>
      </div>
      {status}
      {!!c.paused && <p className="warn">Reminders are paused for this customer.</p>}

      {agreements.map((a) => (
        <section key={a.id} className="card">
          <div className="head">
            <div>
              <h2>
                {a.assetType}
                {a.vehicleNo && ` · ${a.vehicleNo}`} · {rs(a.emiPaise)} a month
              </h2>
              <p className="muted">
                {a.agreementNo && `Agreement ${a.agreementNo} · `}Started {day(a.startDate)}
                {a.principalPaise ? ` · Loan ${rs(a.principalPaise)}` : ''}
              </p>
            </div>
            <button onClick={() => setEditing(a)}>Edit</button>
          </div>
          {!!a.needsCheck && (
            <p className="warn">
              Needs checking: {a.checkReason}. No reminders go out until this is fixed. Press Edit
              to fix it.
            </p>
          )}
          {a.installments.length > 0 && <Emis a={a} today={data.today} />}
          {a.history.length > 0 && (
            <details className="history">
              <summary>Payment history</summary>
              <ul>
                {a.history.map((h) => (
                  <li key={h.id}>
                    EMI {h.seq} ({day(h.dueDate)}):{' '}
                    {h.source === 'assumed'
                      ? 'assumed paid'
                      : `${h.source === 'import' ? 'paid as per the sheet' : `received ${day(h.receivedOn)}`}`}
                    {h.undoneAt && (
                      <span className="bad-text">
                        {' '}
                        · undone {day(h.undoneAt.slice(0, 10))}: {h.undoReason}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}

      <button className="primary" onClick={() => setEditing('new')}>
        Add agreement
      </button>

      {data.messages.length > 0 && (
        <>
          <h2>Messages</h2>
          <MessageTable rows={data.messages} today={data.today} />
        </>
      )}
    </>
  )
}

const OPEN = ['upcoming', 'due_today', 'overdue']

/**
 * The EMIs of one agreement. Only the ones that need a person show at first: anything late or
 * due today, and the next one. The full list opens on request.
 */
function Emis({ a, today }: { a: AgreementView; today: string }): React.JSX.Element {
  const [all, setAll] = useState(false)
  const list = a.installments
  const unpaid = list.filter((i) => OPEN.includes(i.status))
  const next = unpaid.find((i) => i.status === 'upcoming')
  const key = list.filter((i) => i.status === 'overdue' || i.status === 'due_today' || i === next)
  const shown = all ? list : key
  const left = unpaid.reduce((t, i) => t + i.amountPaise, 0)
  return (
    <>
      <p className="summary">
        <strong>
          {list.length - unpaid.length} of {list.length}
        </strong>{' '}
        EMIs paid
        {left > 0 && (
          <>
            {' '}
            · <strong>{rs(left)}</strong> left
          </>
        )}
        {next && <> · next EMI {day(next.dueDate)}</>}
        {!unpaid.length && ' · all done'}
      </p>
      {shown.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>EMI</th>
              <th>Due date</th>
              <th className="num">Amount</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td>{i.seq}</td>
                <td>{day(i.dueDate)}</td>
                <td className={`amt ${i.status}`}>{rs(i.amountPaise)}</td>
                <td>
                  <Status status={i.status} />
                </td>
                <td>
                  <EmiAction emi={{ ...i, installmentId: i.id }} today={today} pickDate />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {shown.length < list.length || all ? (
        <button className="link more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show only what needs action' : `Show all ${list.length} EMIs`}
        </button>
      ) : null}
    </>
  )
}
