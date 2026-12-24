import { useEffect, useState } from 'react'
import { call } from '../api'
import { ErrorText, Field } from '../ui'
import { day, rs, useForm, useLoad } from '../util'
import type { Agreement, SchedulePreview } from '../../../shared/types'

const paiseText = (p: number | null): string => (p === null ? '' : String(p / 100))

export function AgreementForm(props: {
  customerId: number
  agreement?: Agreement
  onDone: () => void
}): React.JSX.Element {
  const a = props.agreement
  const locked = !!a && !a.needsCheck // EMIs exist: dates and amount are fixed
  const [types] = useLoad(() => call('assetTypes.get'), [])
  const [v, bind] = useForm({
    assetType: a?.assetType ?? '',
    vehicleNo: a?.vehicleNo ?? '',
    emiPaise: a ? paiseText(a.emiPaise) : '',
    startDate: a?.startDate ?? '',
    tenureMonths: a?.tenureMonths ? String(a.tenureMonths) : '',
    endDate: a?.endDate ?? '',
    dueDay: a?.dueDay ? String(a.dueDay) : '',
    agreementNo: a?.agreementNo ?? '',
    principalPaise: a ? paiseText(a.principalPaise) : '',
    paidCount: ''
  })
  const [fetched, setPreview] = useState<SchedulePreview | null>(null)
  const [error, setError] = useState<string | null>(null)

  const assetType = v.assetType || types?.[0]?.name || ''
  const isVehicle = types?.find((t) => t.name === assetType)?.vehicle ?? false
  const input = {
    ...v,
    assetType,
    vehicleNo: isVehicle ? v.vehicleNo : '',
    customerId: props.customerId,
    paidCount: v.paidCount
  }

  const ready = !locked && !!v.emiPaise && !!v.startDate && !!(v.tenureMonths || v.endDate)
  const preview = ready ? fetched : null

  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => {
      call('agreements.preview', { ...input, paidCount: '' })
        .then(setPreview)
        .catch(() => setPreview(null))
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the schedule fields matter here
  }, [v.emiPaise, v.startDate, v.tenureMonths, v.endDate, v.dueDay, ready])

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    const done = a
      ? call('agreements.update', { ...input, id: a.id })
      : call('agreements.create', input)
    done.then(props.onDone).catch((err: Error) => setError(err.message))
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>{a ? 'Edit agreement' : 'New agreement'}</h2>
      <div className="grid">
        <Field label="Asset type">
          <select value={assetType} onChange={bind('assetType')}>
            {types?.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
        </Field>
        {isVehicle && (
          <Field label="Vehicle number">
            <input value={v.vehicleNo} onChange={bind('vehicleNo')} placeholder="MH12AB1234" />
          </Field>
        )}
        <Field label="Monthly EMI (₹)">
          <input
            value={v.emiPaise}
            onChange={bind('emiPaise')}
            disabled={locked}
            placeholder="5000"
          />
        </Field>
        <Field label="Start date">
          <input type="date" value={v.startDate} onChange={bind('startDate')} disabled={locked} />
        </Field>
        <Field label="Tenure (months)" hint="Fill this or the end date">
          <input
            value={v.tenureMonths}
            onChange={bind('tenureMonths')}
            disabled={locked}
            placeholder="12"
          />
        </Field>
        <Field label="End date (optional)">
          <input type="date" value={v.endDate} onChange={bind('endDate')} disabled={locked} />
        </Field>
        <Field label="EMI due on day (optional)" hint="Leave empty to use the start date's day">
          <input value={v.dueDay} onChange={bind('dueDay')} disabled={locked} placeholder="10" />
        </Field>
        <Field label="Agreement number (optional)">
          <input value={v.agreementNo} onChange={bind('agreementNo')} />
        </Field>
        <Field label="Loan amount (₹, optional)">
          <input value={v.principalPaise} onChange={bind('principalPaise')} />
        </Field>
        {!a && preview && preview.dueBeforeToday > 0 && (
          <Field
            label="EMIs already paid"
            hint={`${preview.dueBeforeToday} EMIs fell due before today. Lower this if the customer is behind.`}
          >
            <input
              value={v.paidCount}
              onChange={bind('paidCount')}
              placeholder={String(preview.dueBeforeToday)}
            />
          </Field>
        )}
      </div>

      {locked && (
        <p className="muted">The EMI dates and amount cannot change once EMIs are set up.</p>
      )}
      {preview && !preview.needsCheck && (
        <p className="note">
          {preview.count} EMIs of {rs(Math.round(preview.totalPaise / preview.count))}, from{' '}
          {day(preview.firstDueDate)} to {day(preview.lastDueDate)}. Total {rs(preview.totalPaise)}.
        </p>
      )}
      {preview?.needsCheck && (
        <p className="warn">
          Needs checking: {preview.reason}. It can be saved, but gets no reminders until fixed.
        </p>
      )}

      <ErrorText text={error} />
      <div className="actions">
        <button className="primary" type="submit">
          Save
        </button>
        <button type="button" onClick={props.onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
