import { useEffect, useState } from 'react'
import { call } from '../api'
import { ErrorText, Field, Flash, SettingCard, SettingRow } from '../ui'
import { confirmDialog, useFlash } from '../feedback'
import { day, useForm, useLoad } from '../util'
import type { AssetType } from '../../../shared/schemas'
import { ReminderSettings } from './ReminderSettings'
import { Sending } from './Sending'
import { KeyBox } from './SendingSetup'

export function CompanyDetails(): React.JSX.Element {
  const [v, bind, setV] = useForm({
    name: '',
    phone: '',
    address: '',
    grievanceName: '',
    grievancePhone: '',
    grievanceEmail: '',
    grievanceAddress: ''
  })
  const [saved, flash] = useFlash()
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    call('company.get').then(setV)
  }, [setV])

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    call('company.save', v)
      .then(() => {
        setError(null)
        flash('Saved')
      })
      .catch((err: Error) => setError(err.message))
  }

  const text = (label: string, key: keyof typeof v, hint?: string): React.JSX.Element => (
    <SettingRow label={label} hint={hint}>
      {(id) => <input id={id} className="wide" value={v[key]} onChange={bind(key)} />}
    </SettingRow>
  )
  return (
    <form className="setform" onSubmit={save}>
      <SettingCard title="Company" lead="Shown to customers at the end of every message.">
        {text('Company name', 'name')}
        {text('Phone shown in messages', 'phone', 'Customers call this number about their EMI.')}
        {text('Address', 'address')}
      </SettingCard>
      <SettingCard
        title="Grievance officer"
        lead="Added to overdue messages, as RBI asks of NBFCs. Leave empty if the company is not an NBFC."
        foot={
          <>
            <button className="primary" type="submit">
              Save
            </button>
            <Flash text={saved} />
            <ErrorText text={error} />
          </>
        }
      >
        {text('Name', 'grievanceName')}
        {text('Phone', 'grievancePhone')}
        {text('Email', 'grievanceEmail')}
        {text('Address', 'grievanceAddress')}
      </SettingCard>
    </form>
  )
}

function AssetTypes(): React.JSX.Element {
  const [saved, reload] = useLoad(() => call('assetTypes.get'), [])
  const [list, setList] = useState<AssetType[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const shown = list ?? saved ?? []

  const save = (next: AssetType[]): void => {
    setList(next)
    call('assetTypes.save', next)
      .then(() => {
        setError(null)
        reload()
      })
      .catch((e: Error) => setError(e.message))
  }

  return (
    <SettingCard
      title="Asset types"
      lead="What your customers finance. Types with a vehicle number ask for it on every agreement."
    >
      <table className="settable">
        <tbody>
          {shown.map((t, i) => (
            <tr key={t.name}>
              <td>
                <strong>{t.name}</strong>
              </td>
              <td>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={t.vehicle}
                    onChange={() =>
                      save(shown.map((x, j) => (j === i ? { ...x, vehicle: !x.vehicle } : x)))
                    }
                  />
                  Has a vehicle number
                </label>
              </td>
              <td className="end">
                <button className="link" onClick={() => save(shown.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="addrow"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !shown.some((t) => t.name === name.trim())) {
            save([...shown, { name: name.trim(), vehicle: false }])
            setName('')
          }
        }}
      >
        <Field label="New asset type">
          <input placeholder="Like Tempo" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <button type="submit">Add</button>
      </form>
      <ErrorText text={error} />
    </SettingCard>
  )
}

function Backups(): React.JSX.Element {
  const [list] = useLoad(() => call('backup.list'), [])
  const [error, setError] = useState<string | null>(null)
  const fail = (e: Error): void => setError(e.message)
  return (
    <SettingCard
      title="Backup"
      lead="A copy of all data is made every day. The last 14 are kept on this PC."
      foot={
        <>
          <button onClick={() => call('backup.now').catch(fail)}>Make a backup now</button>
          <ErrorText text={error} />
        </>
      }
    >
      {list && list.length > 0 && (
        <table className="settable">
          <tbody>
            {list.slice(0, 20).map((b) => (
              <tr key={b.name}>
                <td>{b.name}</td>
                <td className="muted amt">{Math.ceil(b.size / 1024)} KB</td>
                <td className="end">
                  <button
                    className="link"
                    onClick={() =>
                      void confirmDialog({
                        title: `Restore ${b.name}?`,
                        text: "Everything entered after this backup is replaced. A copy of the current data is kept first. The app restarts, and today's reminders are skipped.",
                        confirm: 'Restore',
                        danger: true
                      }).then((ok) => {
                        if (ok) call('backup.restore', { name: b.name }).catch(fail)
                      })
                    }
                  >
                    Restore
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </SettingCard>
  )
}

function ExcelLayouts(): React.JSX.Element {
  const [data, reload] = useLoad(() => call('layouts.list'), [])
  const [error, setError] = useState<string | null>(null)
  if (!data) return <section className="card">Loading…</section>
  return (
    <>
      <SettingCard
        title="AI column matching"
        lead="The first time a sheet with a new layout is imported, the AI matches its columns once. Only the column headings and the shape of a few values are sent, never names, mobiles or amounts."
      >
        <KeyBox
          name="gemini"
          label="AI key (Gemini API key)"
          saved={data.gemini}
          hint="Free from Google AI Studio (aistudio.google.com), under Get API key."
        />
        <KeyBox
          name="anthropic"
          label="Or a Claude API key"
          saved={data.claude}
          hint="From the Claude Console (platform.claude.com). If both keys are saved, Gemini is used."
        />
      </SettingCard>
      <SettingCard
        title="Saved layouts"
        lead="After an import, its layout is saved here. A sheet with the same columns is then matched without the AI."
      >
        {data.layouts.length === 0 ? (
          <p className="muted">None yet. Import a sheet to save its layout.</p>
        ) : (
          <table className="settable">
            <thead>
              <tr>
                <th>Columns</th>
                <th className="num">Fields used</th>
                <th>Saved on</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.layouts.map((l) => (
                <tr key={l.id}>
                  <td className="body">{l.columns.join(', ')}</td>
                  <td className="amt">{l.fields}</td>
                  <td>{day(l.updatedAt)}</td>
                  <td>
                    <button
                      className="link"
                      onClick={() =>
                        void confirmDialog({
                          title: 'Forget this layout?',
                          text: 'Customers already imported stay. The next sheet like this is matched afresh.',
                          confirm: 'Forget',
                          danger: true
                        }).then((ok) => {
                          if (ok)
                            call('layouts.forget', { id: l.id })
                              .then(reload)
                              .catch((e: Error) => setError(e.message))
                        })
                      }
                    >
                      Forget
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <ErrorText text={error} />
      </SettingCard>
    </>
  )
}

const PARTS = {
  Sending: Sending,
  Reminders: ReminderSettings,
  Company: CompanyDetails,
  'Asset types': AssetTypes,
  'Excel layouts': ExcelLayouts,
  Backup: Backups
}
export type Part = keyof typeof PARTS
const ABOUT: Record<Part, string> = {
  Sending: 'Mode, services, test phones',
  Reminders: 'When, how, and the wording',
  Company: 'Your name and phone',
  'Asset types': 'What you finance',
  'Excel layouts': 'AI matching of columns',
  Backup: 'Daily copies of your data'
}

export function Settings(props: { part: Part; setPart: (p: Part) => void }): React.JSX.Element {
  const { part, setPart } = props
  const Shown = PARTS[part]
  return (
    <div className="settings">
      <nav className="setnav" role="tablist" aria-orientation="vertical" aria-label="Settings">
        {(Object.keys(PARTS) as Part[]).map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={p === part}
            className={p === part ? 'on' : ''}
            onClick={() => setPart(p)}
          >
            <strong>{p}</strong>
            <span>{ABOUT[p]}</span>
          </button>
        ))}
      </nav>
      <div className="setbody" role="tabpanel" aria-label={part}>
        <Shown />
      </div>
    </div>
  )
}
