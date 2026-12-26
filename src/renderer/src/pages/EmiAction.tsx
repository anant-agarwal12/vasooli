import { useState } from 'react'
import { call } from '../api'
import { Icon } from '../ui'
import { day } from '../util'
import type { EmiStatus, PaymentSource } from '../../../core/status'

type Emi = {
  installmentId: number
  status: EmiStatus
  paymentId: number | null
  paidSource: PaymentSource | null
  receivedOn: string | null
}

/** The "Received" tick for one EMI, and its undo with a reason (P1, P4). */
export function EmiAction(props: {
  emi: Emi
  today: string
  pickDate?: boolean
}): React.JSX.Element {
  const { emi } = props
  const [date, setDate] = useState(props.today)
  const [undoing, setUndoing] = useState(false)
  const [picking, setPicking] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const fail = (e: Error): void => setError(e.message)

  if (emi.status === 'assumed') return <span className="muted small">Paid before the app</span>

  if (emi.status === 'received') {
    if (!undoing) {
      return (
        <span className="small">
          {emi.paidSource === 'import'
            ? 'Paid as per the sheet'
            : `Received ${day(emi.receivedOn)}`}{' '}
          <button className="link" onClick={() => setUndoing(true)}>
            Undo
          </button>
        </span>
      )
    }
    return (
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault()
          call('payments.undo', { paymentId: emi.paymentId!, reason }).catch(fail)
        }}
      >
        <input
          autoFocus
          placeholder="Why undo?"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" disabled={!reason.trim()}>
          Undo
        </button>
        <button type="button" className="link" onClick={() => setUndoing(false)}>
          Keep
        </button>
        {error && <span className="bad-text small">{error}</span>}
      </form>
    )
  }

  const tick = (on: string): void => {
    call('payments.tick', { installmentId: emi.installmentId, receivedOn: on }).catch(fail)
  }
  if (picking) {
    return (
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault()
          tick(date || props.today)
        }}
      >
        <input
          type="date"
          className="date"
          aria-label="Received on"
          autoFocus
          value={date}
          max={props.today}
          onChange={(e) => setDate(e.target.value)}
        />
        <button type="submit" className="tick">
          <Icon name="check" />
          Received
        </button>
        <button type="button" className="link" onClick={() => setPicking(false)}>
          Cancel
        </button>
        {error && <span className="bad-text small">{error}</span>}
      </form>
    )
  }
  return (
    <span className="inline">
      <button className="tick" onClick={() => tick(props.today)}>
        <Icon name="check" />
        Received
      </button>
      {props.pickDate && (
        <button className="link quiet" onClick={() => setPicking(true)}>
          Other day
        </button>
      )}
      {error && <span className="bad-text small">{error}</span>}
    </span>
  )
}
