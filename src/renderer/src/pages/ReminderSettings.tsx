import { useEffect, useState } from 'react'
import { call } from '../api'
import { ErrorText, Field, Flash, SettingCard, SettingRow } from '../ui'
import { confirmDialog, useFlash } from '../feedback'
import { day, rs, useLoad } from '../util'
import { messagesPerMonth } from '../../../core/reminders'
import { KIND_LABEL, languageOf, render, variablesFor } from '../../../core/templates'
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
    <>
      <SettingCard
        title="When reminders go"
        lead={`Every day at ${f.sendTime} the app sends that day's reminders by itself. Nothing is ever sent before 8 am or after 7 pm.`}
        foot={
          <>
            <button className="primary" onClick={save}>
              Save
            </button>
            <Flash text={saved} />
            <ErrorText text={error} />
          </>
        }
      >
        <SettingRow
          label="Before the due date"
          hint="A friendly reminder that the EMI is coming up."
        >
          <div className="inline wrap">
            <select
              aria-label="Days before the due date"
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
                name="before-repeat"
                checked={f.beforeRepeat === 'once'}
                onChange={() => set({ beforeRepeat: 'once' })}
              />
              once
            </label>
            <label className="check">
              <input
                type="radio"
                name="before-repeat"
                checked={f.beforeRepeat === 'daily'}
                onChange={() => set({ beforeRepeat: 'daily' })}
              />
              every day until the due date
            </label>
          </div>
        </SettingRow>
        <SettingRow label="On the due date" hint="Sent on the day the EMI is due.">
          <label className="check">
            <input
              type="checkbox"
              checked={f.onDueDate}
              onChange={(e) => set({ onDueDate: e.target.checked })}
            />
            Send a reminder on the due date
          </label>
        </SettingRow>
        <SettingRow
          label="After the due date"
          hint="Only while the EMI is not received. Always by SMS, never WhatsApp."
        >
          <div className="inline wrap">
            <label className="check">
              <input
                type="checkbox"
                checked={f.afterEnabled}
                onChange={(e) => set({ afterEnabled: e.target.checked })}
              />
              Send on these days after:
            </label>
            {f.afterEnabled && (
              <input
                aria-label="Days after the due date"
                className="short"
                value={f.afterDays}
                onChange={(e) => set({ afterDays: e.target.value })}
              />
            )}
          </div>
        </SettingRow>
        <SettingRow
          label="Time"
          hint="The daily run. Import or add customers after this time and their reminders go at once."
        >
          {(id) => (
            <input
              id={id}
              type="time"
              className="time"
              min="08:00"
              max="18:30"
              value={f.sendTime}
              onChange={(e) => set({ sendTime: e.target.value })}
            />
          )}
        </SettingRow>
        <SettingRow label="Send by" hint="Overdue reminders always go by SMS.">
          <div className="choices">
            {(['whatsapp', 'sms', 'both'] as const).map((c) => (
              <label key={c} className="check">
                <input
                  type="radio"
                  name="send-by"
                  checked={f.channels === c}
                  onChange={() => set({ channels: c })}
                />
                {c === 'both' ? 'WhatsApp and SMS' : CHANNEL[c]}
              </label>
            ))}
          </div>
        </SettingRow>
        <p className="note">
          About {perCustomer} {perCustomer === 1 ? 'message' : 'messages'} a month for each
          customer, so about {perCustomer * data.activeCustomers} for {data.activeCustomers}{' '}
          customers. Overdue reminders come on top.
        </p>
      </SettingCard>
      <SettingCard
        title="Next 7 days with these settings"
        lead="Who would get what. Nothing is saved or sent here."
      >
        <Preview form={f} />
      </SettingCard>
    </>
  )
}

function Wording(): React.JSX.Element | null {
  const [data, reload] = useLoad(() => call('reminders.get'), [])
  const [company] = useLoad(() => call('company.get'), [])
  const [error, setError] = useState<string | null>(null)
  const [saved, flash] = useFlash()
  if (!data || !company) return null
  const choose = (language: 'en' | 'hi'): void => {
    if (language === data.language) return
    void confirmDialog({
      title: language === 'hi' ? 'Send messages in Hindi?' : 'Send messages in English?',
      text: 'All five messages change to the standard wording in this language. Your own changes to the wording, and the approved template IDs, are cleared. New messages use it from now on.',
      confirm: language === 'hi' ? 'Use Hindi' : 'Use English'
    }).then((ok) => {
      if (!ok) return
      call('templates.setLanguage', { language })
        .then(() => {
          setError(null)
          reload()
          flash('Saved')
        })
        .catch((e: Error) => setError(e.message))
    })
  }
  return (
    <SettingCard
      title="Message wording"
      lead={
        <>
          What is sent must match the wording approved by WhatsApp and the SMS registry exactly.
          Words in braces are filled in for each customer, like {'{customer_name}'} and{' '}
          {'{emi_amount}'}.
        </>
      }
    >
      <SettingRow
        label="Message language"
        hint="The language customers get their reminders in. Each wording needs its own approval."
      >
        <div className="langrow">
          <div className="segmented" role="radiogroup" aria-label="Message language">
            {(
              [
                ['en', 'English'],
                ['hi', 'हिंदी  Hindi']
              ] as const
            ).map(([v, l]) => (
              <label key={v} className={data.language === v ? 'on' : ''}>
                <input
                  type="radio"
                  name="message-language"
                  checked={data.language === v}
                  onChange={() => choose(v)}
                />
                {l}
              </label>
            ))}
          </div>
          <Flash text={saved} />
        </div>
        <ErrorText text={error} />
      </SettingRow>
      <div className="templates">
        {data.templates.map((t) => (
          <TemplateBox key={`${t.kind}-${t.channel}-${t.body}`} t={t} company={company} />
        ))}
      </div>
    </SettingCard>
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
      props.company,
      languageOf(body)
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
