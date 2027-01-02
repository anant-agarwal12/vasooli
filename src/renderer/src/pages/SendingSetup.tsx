import { useState } from 'react'
import { call } from '../api'
import { ErrorText, Flash, SettingCard, SettingRow } from '../ui'
import { useFlash } from '../feedback'
import { useLoad } from '../util'
import type { SendingSetup as Setup } from '../../../shared/schemas'

export function KeyBox(props: {
  name: 'fast2sms' | 'meta' | 'anthropic' | 'gemini'
  label: string
  saved: boolean
  hint?: React.ReactNode
}): React.JSX.Element {
  const [value, setValue] = useState('')
  const [saved, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  return (
    <SettingRow label={props.label} hint={props.hint}>
      {(id) => (
        <>
          <div className="inline key">
            <input
              id={id}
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
            <Flash text={saved} />
          </div>
          {props.saved && !saved && <small className="good-text">A key is saved.</small>}
          {error && <small className="bad-text">{error}</small>}
        </>
      )}
    </SettingRow>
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
    <SettingCard
      title="Who sends"
      lead="The services that carry your messages. Keys are saved with Windows' own encryption and never shown again."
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
      <KeyBox
        name="fast2sms"
        label="Fast2SMS API key"
        saved={data.keys.fast2sms}
        hint="From Fast2SMS, under Dev API. Test numbers mode needs only this key."
      />
      <SettingRow
        label="SMS sender name"
        hint="Live mode only. The 6-letter name approved for you, like ABCFIN. Live also needs a DLT template ID for each SMS, under Reminders."
      >
        {(id) => (
          <input
            id={id}
            className="mid"
            value={f.smsSenderId}
            placeholder="Like ABCFIN"
            onChange={(e) => set({ smsSenderId: e.target.value })}
          />
        )}
      </SettingRow>
      <SettingRow
        label="WhatsApp"
        hint="Who sends WhatsApp messages. Overdue reminders never go by WhatsApp."
      >
        <div className="choices">
          {PROVIDERS.map(([v, l]) => (
            <label key={v} className="check">
              <input
                type="radio"
                name="whatsapp-provider"
                checked={f.whatsappProvider === v}
                onChange={() => set({ whatsappProvider: v })}
              />
              {l}
            </label>
          ))}
        </div>
      </SettingRow>
      {f.whatsappProvider === 'meta' && (
        <KeyBox name="meta" label="Meta access token" saved={data.keys.meta} />
      )}
      {f.whatsappProvider !== 'none' && (
        <>
          <SettingRow label="WhatsApp phone number ID">
            {(id) => (
              <input
                id={id}
                className="mid"
                value={f.whatsappPhoneNumberId}
                onChange={(e) => set({ whatsappPhoneNumberId: e.target.value })}
              />
            )}
          </SettingRow>
          {f.whatsappProvider === 'meta' && (
            <SettingRow label="Template language code" hint="As approved by Meta, like en or hi.">
              {(id) => (
                <input
                  id={id}
                  className="short"
                  value={f.whatsappLanguage}
                  placeholder="en"
                  onChange={(e) => set({ whatsappLanguage: e.target.value })}
                />
              )}
            </SettingRow>
          )}
          <SettingRow
            label="WhatsApp people per day"
            hint="The most people WhatsApp lets your number message in a day."
          >
            {(id) => (
              <input
                id={id}
                className="short"
                value={String(f.dailyLimit)}
                onChange={(e) =>
                  set({ dailyLimit: Number(e.target.value.replace(/\D/g, '')) || 0 })
                }
              />
            )}
          </SettingRow>
        </>
      )}
    </SettingCard>
  )
}
