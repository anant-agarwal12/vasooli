import { useEffect, useState } from 'react'
import { call } from '../api'
import { ErrorText, Field, Flash } from '../ui'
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

  return (
    <form className="card form" onSubmit={save}>
      <h2>Company</h2>
      <div className="grid">
        <Field label="Company name">
          <input value={v.name} onChange={bind('name')} />
        </Field>
        <Field label="Phone shown in messages">
          <input value={v.phone} onChange={bind('phone')} />
        </Field>
        <Field label="Address">
          <input value={v.address} onChange={bind('address')} />
        </Field>
      </div>
      <h2>Grievance officer</h2>
      <p className="muted">Added to overdue messages. Leave empty if the company is not an NBFC.</p>
      <div className="grid">
        <Field label="Name">
          <input value={v.grievanceName} onChange={bind('grievanceName')} />
        </Field>
        <Field label="Phone">
          <input value={v.grievancePhone} onChange={bind('grievancePhone')} />
        </Field>
        <Field label="Email">
          <input value={v.grievanceEmail} onChange={bind('grievanceEmail')} />
        </Field>
        <Field label="Address">
          <input value={v.grievanceAddress} onChange={bind('grievanceAddress')} />
        </Field>
      </div>
      <ErrorText text={error} />
      <div className="actions">
        <button className="primary" type="submit">
          Save
        </button>
        <Flash text={saved} />
      </div>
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
    <section className="card">
      <h2>Asset types</h2>
      <table>
        <tbody>
          {shown.map((t, i) => (
            <tr key={t.name}>
              <td>{t.name}</td>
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
              <td>
                <button className="link" onClick={() => save(shown.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="bar"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !shown.some((t) => t.name === name.trim())) {
            save([...shown, { name: name.trim(), vehicle: false }])
            setName('')
          }
        }}
      >
        <input
          placeholder="New asset type"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit">Add</button>
      </form>
      <ErrorText text={error} />
    </section>
  )
}

function Backups(): React.JSX.Element {
  const [list] = useLoad(() => call('backup.list'), [])
  const [error, setError] = useState<string | null>(null)
  const fail = (e: Error): void => setError(e.message)
  return (
    <section className="card">
      <h2>Backup</h2>
      <p className="muted">A copy is made every day. The last 14 are kept on this PC.</p>
      {list && list.length > 0 && (
        <table>
          <tbody>
            {list.slice(0, 20).map((b) => (
              <tr key={b.name}>
                <td>{b.name}</td>
                <td className="muted">{Math.ceil(b.size / 1024)} KB</td>
                <td>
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
      <div className="actions">
        <button onClick={() => call('backup.now').catch(fail)}>Make a backup now</button>
      </div>
      <ErrorText text={error} />
    </section>
  )
}

function ExcelLayouts(): React.JSX.Element {
  const [data, reload] = useLoad(() => call('layouts.list'), [])
  const [error, setError] = useState<string | null>(null)
  if (!data) return <section className="card">Loading…</section>
  return (
    <section className="card">
      <h2>Excel layouts</h2>
      <p className="muted">
        The first time you import a sheet with a new layout, the AI matches its columns once. After
        you import it, the layout is saved here and the same layout is matched without the AI. If
        your sheet changes, it is a new layout and the AI matches it again.
      </p>
      <div className="grid">
        <KeyBox name="gemini" label="AI key (Gemini API key)" saved={data.gemini} />
        <KeyBox name="anthropic" label="Or a Claude API key" saved={data.claude} />
      </div>
      <p className="muted small">
        Get a free Gemini key in Google AI Studio (aistudio.google.com), under Get API key. If both
        keys are saved, Gemini is used. Only the column headings and the shape of a few values are
        sent, never names, mobiles or amounts.
      </p>
      <h3>Saved layouts</h3>
      {data.layouts.length === 0 ? (
        <p className="muted">None yet. Import a sheet to save its layout.</p>
      ) : (
        <table>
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
    </section>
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

export function Settings(props: { part: Part; setPart: (p: Part) => void }): React.JSX.Element {
  const { part, setPart } = props
  const Shown = PARTS[part]
  return (
    <>
      <div className="tabs sub" role="tablist">
        {(Object.keys(PARTS) as Part[]).map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={p === part}
            className={p === part ? 'tab on' : 'tab'}
            onClick={() => setPart(p)}
          >
            {p}
          </button>
        ))}
      </div>
      <Shown />
    </>
  )
}
