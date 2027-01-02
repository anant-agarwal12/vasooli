import { useState } from 'react'
import { call } from '../api'
import { ErrorText, Field, Flash } from '../ui'
import { useFlash } from '../feedback'
import { useLoad } from '../util'
import type { SendingSetup as Setup } from '../../../shared/schemas'

export function KeyBox(props: {
  name: 'fast2sms' | 'meta' | 'anthropic' | 'gemini'
  label: string
  saved: boolean
}): React.JSX.Element {
  const [value, setValue] = useState('')
  const [saved, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  return (
    <Field label={props.label}>
      <div className="inline">
        <input
          type="password"
          autoComplete="off"
          placeholder={props.saved ? 'Saved. Paste a new one to replace it' : 'Paste it here'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          type="button"
          disabled={!value.trim()}
          onClick={() =>
            call('sending.saveKey', { name: props.name, value })
              .then(() => {
                setValue('')
                setError(null)
                flash('Key saved')
              })
              .catch((e: Error) => setError(e.message))
          }
        >
          Save key
        </button>
      </div>
      <Flash text={saved} />
      {error && <small className="bad-text">{error}</small>}
    </Field>
  )
}

const PROVIDERS = [
  ['none', 'Not set up'],
  ['fast2sms', 'Fast2SMS (a business number connected in Fast2SMS)'],
  ['meta', "Meta's free test number (to try it on your own phones)"]
] as const

/** Who sends each channel (N1). Changing it applies from the next message. */
export function SendingSetup(): React.JSX.Element | null {
  const [data] = useLoad(() => call('sending.getSetup'), [])
  const [form, setForm] = useState<Setup | null>(null)
  const [saved, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  if (!data) return null
  const f = form ?? data.setup
  const set = (patch: Partial<Setup>): void => {
    setForm({ ...f, ...patch })
  }
  const save = (): void => {
    call('sending.saveSetup', f)
      .then(() => {
        setError(null)
        flash('Saved')
      })
      .catch((e: Error) => setError(e.message))
  }
  return (
    <section className="card">
      <h2>Who sends</h2>
      <h3>SMS by Fast2SMS</h3>
      <div className="grid">
        <KeyBox name="fast2sms" label="Fast2SMS API key" saved={data.keys.fast2sms} />
        <Field label="SMS sender name (Live only)">
          <input
            value={f.smsSenderId}
            placeholder="Like ABCFIN"
            onChange={(e) => set({ smsSenderId: e.target.value })}
          />
        </Field>
      </div>
      <p className="muted small">
        Test numbers mode needs only the key. Live also needs the sender name and an approved
        template ID for each SMS, set under Reminders.
      </p>
      <h3>WhatsApp</h3>
      <div className="rows">
        {PROVIDERS.map(([v, l]) => (
          <label key={v} className="check">
            <input
              type="radio"
              checked={f.whatsappProvider === v}
              onChange={() => set({ whatsappProvider: v })}
            />
            {l}
          </label>
        ))}
      </div>
      {f.whatsappProvider !== 'none' && (
        <div className="grid">
          {f.whatsappProvider === 'meta' && (
            <KeyBox name="meta" label="Meta access token" saved={data.keys.meta} />
          )}
          <Field label="WhatsApp phone number ID">
            <input
              value={f.whatsappPhoneNumberId}
              onChange={(e) => set({ whatsappPhoneNumberId: e.target.value })}
            />
          </Field>
          {f.whatsappProvider === 'meta' && (
            <Field label="Template language code">
              <input
                value={f.whatsappLanguage}
                placeholder="en"
                onChange={(e) => set({ whatsappLanguage: e.target.value })}
              />
            </Field>
          )}
          <Field label="WhatsApp people per day">
            <input
              value={String(f.dailyLimit)}
              onChange={(e) => set({ dailyLimit: Number(e.target.value.replace(/\D/g, '')) || 0 })}
            />
          </Field>
        </div>
      )}
      <div className="actions">
        <button className="primary" onClick={save}>
          Save
        </button>
        <Flash text={saved} />
      </div>
      <ErrorText text={error} />
    </section>
  )
}
