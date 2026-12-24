import { useState } from 'react'
import { call } from '../api'
import { ErrorText } from '../ui'
import { day, phone, rs, useLoad } from '../util'
import { FIELDS } from '../../../core/columns'
import type { ImportPreview, ImportRow, SheetInfo } from '../../../shared/types'

type Mapping = Record<string, number | null>

const STATUS_TEXT: Record<ImportRow['status'], string> = {
  new: 'New',
  updated: 'Updated',
  unchanged: 'No change',
  rejected: 'Rejected'
}

function Choose({ onChosen }: { onChosen: (s: SheetInfo) => void }): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="card">
      <h2>Import customers from Excel</h2>
      <p className="muted">
        Choose an .xlsx, .xls or .csv file. Nothing is saved until you confirm.
      </p>
      <div className="actions">
        <button
          className="primary"
          onClick={() =>
            call('import.choose')
              .then((s) => s && onChosen(s))
              .catch((e: Error) => setError(e.message))
          }
        >
          Choose file
        </button>
        <button className="link" onClick={() => call('import.blankSheet')}>
          Download a blank sheet
        </button>
      </div>
      <ErrorText text={error} />
    </section>
  )
}

function Match(props: {
  sheet: SheetInfo
  mapping: Mapping
  setMapping: (m: Mapping) => void
  onNext: () => void
  onBack: () => void
  error: string | null
}): React.JSX.Element {
  const { sheet, mapping } = props
  const missing = FIELDS.filter((f) => f.required && (mapping[f.key] ?? null) === null)
  return (
    <section className="card">
      <h2>
        {sheet.fileName}: {sheet.rowCount} rows
      </h2>
      <p className="muted">
        {sheet.remembered
          ? 'Using the column match from last time. Check it and press Next.'
          : 'Tell the app which column holds what. Fields marked * are needed.'}
      </p>
      <table className="match">
        <tbody>
          {FIELDS.map((f) => {
            const col = mapping[f.key] ?? null
            return (
              <tr key={f.key}>
                <td>
                  {f.label}
                  {f.required && ' *'}
                </td>
                <td>
                  <select
                    value={col === null ? '' : String(col)}
                    onChange={(e) =>
                      props.setMapping({
                        ...mapping,
                        [f.key]: e.target.value === '' ? null : Number(e.target.value)
                      })
                    }
                  >
                    <option value="">Not in this sheet</option>
                    {sheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="muted">{col === null ? '' : sheet.sample[0]?.[col]}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {missing.length > 0 && (
        <p className="warn">Still needed: {missing.map((f) => f.label).join(', ')}</p>
      )}
      <ErrorText text={props.error} />
      <div className="actions">
        <button className="primary" disabled={missing.length > 0} onClick={props.onNext}>
          Next: preview
        </button>
        <button onClick={props.onBack}>Choose another file</button>
      </div>
    </section>
  )
}

function Preview(props: {
  preview: ImportPreview
  done: boolean
  onConfirm: () => void
  onBack: () => void
  error: string | null
}): React.JSX.Element {
  const { counts, rows } = props.preview
  const [show, setShow] = useState<ImportRow['status']>(counts.rejected ? 'rejected' : 'new')
  const list = rows.filter((r) => r.status === show)
  const saving = counts.new + counts.updated
  return (
    <section className="card">
      <h2>{props.done ? 'Import finished' : 'Check before saving'}</h2>
      <div className="tabs">
        {(['new', 'updated', 'unchanged', 'rejected'] as const).map((s) => (
          <button key={s} className={s === show ? 'tab on' : 'tab'} onClick={() => setShow(s)}>
            {STATUS_TEXT[s]}: {counts[s]}
          </button>
        ))}
      </div>
      {list.length === 0 && <p className="muted">None.</p>}
      {list.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Row</th>
              <th>Name</th>
              <th>First EMI</th>
              <th>Last EMI</th>
              <th>{show === 'rejected' ? 'Problem' : 'Details'}</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 500).map((r) => (
              <tr key={r.row}>
                <td>{r.row}</td>
                <td>{r.name}</td>
                <td>{day(r.firstDueDate)}</td>
                <td>{day(r.lastDueDate)}</td>
                <td>
                  {[...r.reasons, ...r.changes].join('; ')}
                  {r.paid && (
                    <span className={r.paid.startsWith('Needs') ? 'warn-text' : ''}>{r.paid}</span>
                  )}
                  {r.overdueNow > 0 && <span className="bad-text"> · {r.overdueNow} overdue</span>}
                  {r.remindersToday > 0 && (
                    <span className="muted">
                      {' '}
                      · {r.remindersToday} {r.remindersToday === 1 ? 'reminder' : 'reminders'} today
                    </span>
                  )}
                  {r.differences.map((d) => (
                    <div key={d} className="warn-text">
                      {d}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list.length > 500 && <p className="muted">Showing the first 500.</p>}
      <ErrorText text={props.error} />
      <div className="actions">
        {!props.done && (
          <button className="primary" disabled={saving === 0} onClick={props.onConfirm}>
            Save {saving} {saving === 1 ? 'row' : 'rows'}
          </button>
        )}
        {counts.rejected > 0 && (
          <button onClick={() => call('import.saveRejected')}>Save rejected rows to Excel</button>
        )}
        <button onClick={props.onBack}>{props.done ? 'Import another file' : 'Back'}</button>
      </div>
    </section>
  )
}

function OldDues(): React.JSX.Element | null {
  const [list] = useLoad(() => call('oldDues.list'), [])
  const [behind, setBehind] = useState<Record<number, string>>({})
  const [error, setError] = useState<string | null>(null)
  if (!list || list.length === 0) return null
  const mark = (agreementId: number, n: number): void => {
    setError(null)
    call('oldDues.mark', { agreementId, behind: n }).catch((e: Error) => setError(e.message))
  }
  return (
    <section className="card">
      <h2>Check old dues: {list.length}</h2>
      <p className="muted">
        These agreements had no paid information, so earlier EMIs were assumed paid. If a customer
        is behind, enter how many EMIs. Reminders for coming EMIs go out either way.
      </p>
      <ErrorText text={error} />
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Asset</th>
            <th>EMI</th>
            <th>Assumed paid</th>
            <th>EMIs behind</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <tr key={d.agreementId}>
              <td>
                {d.name}
                <div className="muted small">{phone(d.mobile)}</div>
              </td>
              <td>{d.asset}</td>
              <td>{rs(d.emiPaise)}</td>
              <td>
                {d.assumedCount}, last {day(d.latestDue)}
              </td>
              <td>
                <input
                  className="narrow"
                  value={behind[d.agreementId] ?? ''}
                  placeholder="0"
                  onChange={(e) => setBehind({ ...behind, [d.agreementId]: e.target.value })}
                />
              </td>
              <td className="actions tight">
                <button
                  disabled={!behind[d.agreementId]}
                  onClick={() => mark(d.agreementId, Number(behind[d.agreementId]))}
                >
                  Save
                </button>
                <button onClick={() => mark(d.agreementId, 0)}>All paid</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function Import(): React.JSX.Element {
  const [sheet, setSheet] = useState<SheetInfo | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reset = (): void => {
    setSheet(null)
    setPreview(null)
    setDone(false)
    setError(null)
  }
  const run = (m: 'import.preview' | 'import.confirm'): void => {
    setError(null)
    call(m, { mapping })
      .then((p) => {
        setPreview(p)
        setDone(m === 'import.confirm')
      })
      .catch((e: Error) => setError(e.message))
  }

  return (
    <>
      {!sheet && (
        <Choose
          onChosen={(s) => {
            setSheet(s)
            setMapping(s.mapping as Mapping)
          }}
        />
      )}
      {sheet && !preview && (
        <Match
          sheet={sheet}
          mapping={mapping}
          setMapping={setMapping}
          onNext={() => run('import.preview')}
          onBack={reset}
          error={error}
        />
      )}
      {sheet && preview && (
        <Preview
          preview={preview}
          done={done}
          onConfirm={() => run('import.confirm')}
          onBack={done ? reset : () => setPreview(null)}
          error={error}
        />
      )}
      <OldDues />
    </>
  )
}
