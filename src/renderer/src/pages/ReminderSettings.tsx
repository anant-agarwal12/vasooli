import { useEffect, useState } from 'react'
import { call } from '../api'
import { ErrorText, Field, Flash } from '../ui'
import { useFlash } from '../feedback'
import { day, rs, useLoad } from '../util'
import { messagesPerMonth } from '../../../core/reminders'
import { KIND_LABEL, render, variablesFor } from '../../../core/templates'
import type { ReminderSettingsData } from '../../../shared/schemas'
import type { PreviewDay } from '../../../shared/types'
import type { TemplateView } from '../../../shared/api'

type Form = Omit<ReminderSettingsData, 'afterDays'> & { afterDays: string }

const CHANNEL = { whatsapp: 'WhatsApp', sms: 'SMS' }
function Preview({ form }: { form: Form }): React.JSX.Element {
  const [days, setDays] = useState<PreviewDay[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The form object is rebuilt on every render; only a change in its values should reload.
  const key = JSON.stringify(form)
  useEffect(() => {
    const t = setTimeout(() => {
      call('reminders.preview', JSON.parse(key) as Form)
        .then((d) => {
          setDays(d)
          setError(null)
        })
        .catch((e: Error) => setError(e.message))
    }, 300)
    return () => clearTimeout(t)
  }, [key])
  if (error) return <ErrorText text={error} />
  if (!days) return <p className="muted">Working out the next 7 days…</p>
  return (
    <div className="preview">
      {days.map((d) => (
        <details key={d.date} open={d.items.length > 0 && d.items.length <= 5}>
          <summary>
            <strong>{day(d.date)}</strong>{' '}
            <span className="muted">
              {d.items.length === 0
                ? 'nothing'
                : `${d.items.length} ${d.items.length === 1 ? 'reminder' : 'reminders'}`}
            </span>
          </summary>
          <ul>
            {d.items.map((i) => (
              <li key={`${i.agreementId}-${i.channel}`} title={i.body}>
                {i.name} · {KIND_LABEL[i.kind].toLowerCase()} · {CHANNEL[i.channel]} ·{' '}
                {rs(i.amountPaise)}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}

function Reminders(): React.JSX.Element | null {
  const [data] = useLoad(() => call('reminders.get'), [])
  const [form, setForm] = useState<Form | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, flash] = useFlash()
  if (!data) return null
  const f: Form = form ?? { ...data.settings, afterDays: data.settings.afterDays.join(', ') }
  const set = (patch: Partial<Form>): void => {
    setForm({ ...f, ...patch })
  }
  const perCustomer = messagesPerMonth({ ...f, afterDays: [] })

  const save = (): void => {
    call('reminders.save', f)
      .then(() => {
        setError(null)
        flash('Saved')
      })
      .catch((e: Error) => setError(e.message))
  }

  return (
    <section className="card">
      <h2>When reminders go</h2>
      <div className="rows">
        <div className="line">
          <span className="what">Before the due date</span>
          <select
            value={f.beforeDays}
            onChange={(e) => set({ beforeDays: Number(e.target.value) })}
          >
            {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'day' : 'days'} before
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="radio"
              checked={f.beforeRepeat === 'once'}
              onChange={() => set({ beforeRepeat: 'once' })}
            />
            once
          </label>
          <label className="check">
            <input
              type="radio"
              checked={f.beforeRepeat === 'daily'}
              onChange={() => set({ beforeRepeat: 'daily' })}
            />
            every day until the due date
          </label>
        </div>
        <div className="line">
          <label className="check what">
            <input
              type="checkbox"
              checked={f.onDueDate}
              onChange={(e) => set({ onDueDate: e.target.checked })}
            />
            On the due date
          </label>
        </div>
        <div className="line">
          <label className="check what">
            <input
              type="checkbox"
              checked={f.afterEnabled}
              onChange={(e) => set({ afterEnabled: e.target.checked })}
            />
            After the due date
          </label>
          {f.afterEnabled && (
            <>
              <span>on these days after:</span>
              <input
                className="short"
                value={f.afterDays}
                onChange={(e) => set({ afterDays: e.target.value })}
              />
              <span className="muted small">while the EMI is not received. Always by SMS.</span>
            </>
          )}
        </div>
        <div className="line">
          <span className="what">Time</span>
          <input
            type="time"
            className="time"
            min="08:00"
            max="18:30"
            value={f.sendTime}
            onChange={(e) => set({ sendTime: e.target.value })}
          />
          <span className="muted small">Nothing is ever sent before 8 am or after 7 pm.</span>
        </div>
        <div className="line">
          <span className="what">Send by</span>
          {(['whatsapp', 'sms', 'both'] as const).map((c) => (
            <label key={c} className="check">
              <input
                type="radio"
                checked={f.channels === c}
                onChange={() => set({ channels: c })}
              />
              {c === 'both' ? 'WhatsApp and SMS' : CHANNEL[c]}
            </label>
          ))}
        </div>
      </div>
      <p className="note">
        About {perCustomer} {perCustomer === 1 ? 'message' : 'messages'} a month for each customer,
        so about {perCustomer * data.activeCustomers} for {data.activeCustomers} customers. Overdue
        reminders come on top.
      </p>
      <ErrorText text={error} />
      <div className="actions">
        <button className="primary" onClick={save}>
          Save
        </button>
        <Flash text={saved} />
      </div>
      <h2>Next 7 days with these settings</h2>
      <Preview form={f} />
    </section>
  )
}

function Wording(): React.JSX.Element | null {
  const [data] = useLoad(() => call('reminders.get'), [])
  const [company] = useLoad(() => call('company.get'), [])
  if (!data || !company) return null
  return (
    <section className="card">
      <h2>Message wording</h2>
      <p className="muted">
        What is sent must match the wording approved by WhatsApp and the SMS registry exactly. Words
        in braces are filled in for each customer: {'{customer_name}'}, {'{emi_amount}'},{' '}
        {'{overdue_amount}'}, {'{asset}'}, {'{due_date}'}, {'{company_name}'}, {'{company_phone}'},{' '}
        {'{grievance_contact}'}.
      </p>
      {data.templates.map((t) => (
        <TemplateBox key={`${t.kind}-${t.channel}`} t={t} company={company} />
      ))}
    </section>
  )
}

function TemplateBox(props: {
  t: TemplateView
  company: Parameters<typeof variablesFor>[2]
}): React.JSX.Element {
  const { t } = props
  const [body, setBody] = useState(t.body)
  const [templateId, setTemplateId] = useState(t.providerTemplateId)
  const [saved, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  const sample = render(
    body,
    variablesFor(
      t.kind,
      {
        customerName: 'Ramesh Kumar',
        vehicleNo: 'MH12AB1234',
        assetType: 'Car',
        dueDate: '2027-02-05',
        amountPaise: 500000
      },
      props.company
    )
  )
  const changed = body !== t.body || templateId !== t.providerTemplateId
  return (
    <details className="template">
      <summary>
        <span className="what">
          {KIND_LABEL[t.kind]} <span className="muted">by {CHANNEL[t.channel]}</span>
        </span>
        <span className="muted small clip">{body}</span>
      </summary>
      <Field label="Wording">
        <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        <small className="muted">Example: {sample}</small>
      </Field>
      <Field
        label={t.channel === 'sms' ? 'DLT template ID' : 'Approved template ID or name'}
        hint={t.channel === 'sms' ? 'Needed for Live sending only.' : undefined}
      >
        <input
          className="template-id"
          value={templateId}
          onChange={(e) => setTemplateId(e.target.value)}
        />
      </Field>
      <div className="actions">
        <button
          disabled={!changed}
          onClick={() =>
            call('templates.save', {
              kind: t.kind,
              channel: t.channel,
              body,
              providerTemplateId: templateId
            })
              .then(() => {
                setError(null)
                flash('Saved')
              })
              .catch((e: Error) => setError(e.message))
          }
        >
          Save wording
        </button>
        <Flash text={saved} />
      </div>
      <ErrorText text={error} />
    </details>
  )
}

export function ReminderSettings(): React.JSX.Element {
  return (
    <>
      <Reminders />
      <Wording />
    </>
  )
}
