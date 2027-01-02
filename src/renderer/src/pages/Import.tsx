import { useState } from 'react'
import { call } from '../api'
import { ErrorText, Icon } from '../ui'
import { day, phone, rs, useLoad } from '../util'
import { FIELDS, missingRequired, type Mapping as CoreMapping } from '../../../core/columns'
import type { ImportPreview, ImportRow, SheetInfo } from '../../../shared/types'

type Mapping = Record<string, number | null>

const STATUS_TEXT: Record<ImportRow['status'], string> = {
  new: 'New',
  updated: 'Updated',
  unchanged: 'No change',
  rejected: 'Rejected'
}

const STEPS = ['Choose file', 'Match columns', 'Check', 'Done'] as const

function Steps({ at }: { at: number }): React.JSX.Element {
  return (
    <ol className="steps" aria-label="Import steps">
      {STEPS.map((s, i) => (
        <li
          key={s}
          className={i < at ? 'done' : i === at ? 'now' : ''}
          aria-current={i === at ? 'step' : undefined}
        >
          <span className="dot">{i < at ? <Icon name="check" /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  )
}

function Choose({ onChosen }: { onChosen: (s: SheetInfo) => void }): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="card choose">
      <h2>Import customers from Excel</h2>
      <p className="muted">
        Use your own sheet as it is. The app finds the columns it needs: the customer&apos;s name,
        mobile, monthly EMI, and a start date or first EMI date. Other columns are left out. Nothing
        is saved until you check and confirm.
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
          <Icon name="import" />
          Choose file
        </button>
        <button className="link" onClick={() => call('import.blankSheet')}>
          <Icon name="download" />
          Download a blank sheet
        </button>
      </div>
      <p className="muted small">Excel (.xlsx, .xls) or .csv files.</p>
      <ErrorText text={error} />
    </section>
  )
}

type Field = (typeof FIELDS)[number]

function Match(props: {
  sheet: SheetInfo
  mapping: Mapping
  setMapping: (m: Mapping) => void
  reread: (choice: { sheet: string; headerRow: number }) => void
  /** Fields the AI matched, shown for checking. */
  aiFields: string[]
  matchWithAi: () => void
  openSettings: () => void
  onNext: () => void
  onBack: () => void
  busy: string | null
  error: string | null
}): React.JSX.Element {
  const { sheet, mapping } = props
  const col = (k: string): number | null => mapping[k] ?? null
  const missing = missingRequired(mapping as CoreMapping)
  const needed = (f: Field): boolean =>
    f.required || ((f.key === 'startDate' || f.key === 'firstEmiDate') && missing.length > 0)
  const found = FIELDS.filter((f) => col(f.key) !== null)
  const ask = FIELDS.filter((f) => col(f.key) === null && needed(f))
  const optional = FIELDS.filter((f) => col(f.key) === null && !needed(f))
  const usedCols = new Set(Object.values(mapping).filter((v) => v !== null))
  const unused = sheet.headers.filter((h, i) => h && !usedCols.has(i))

  const row = (f: Field): React.JSX.Element => {
    const c = col(f.key)
    const byAi = props.aiFields.includes(f.key)
    const guessed = byAi || sheet.guessed.includes(f.key)
    return (
      <div key={f.key} className={`map-row${guessed ? ' guessed' : ''}`}>
        <label htmlFor={`map-${f.key}`}>{f.label}</label>
        <select
          id={`map-${f.key}`}
          value={c === null ? '' : String(c)}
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
        <span className="sample">
          {c !== null && (sheet.sample[0]?.[c] || <span className="muted">empty</span>)}
          {guessed && (
            <span className="hint">
              {byAi ? 'Matched by AI. Please check.' : 'Found by its values. Please check.'}
            </span>
          )}
        </span>
      </div>
    )
  }

  return (
    <section className="card">
      <div className="head">
        <div>
          <h2>{sheet.fileName}</h2>
          <p className="muted">
            {sheet.rowCount} rows.{' '}
            {sheet.remembered
              ? 'Using your saved layout for this sheet. No AI call needed.'
              : 'Check what the app matched, then press Next.'}
            {sheet.remembered && sheet.aiKey && (
              <>
                {' '}
                <button className="link" disabled={!!props.busy} onClick={props.matchWithAi}>
                  {props.busy === 'AI is matching…' ? 'AI is matching…' : 'Match with AI again'}
                </button>
              </>
            )}
          </p>
        </div>
        <div className="inline source">
          {sheet.sheetNames.length > 1 && (
            <label className="field">
              <span>Sheet</span>
              <select
                value={sheet.sheetName}
                onChange={(e) => props.reread({ sheet: e.target.value, headerRow: 0 })}
              >
                {sheet.sheetNames.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Headings on row</span>
            <select
              value={sheet.headerRow}
              onChange={(e) =>
                props.reread({ sheet: sheet.sheetName, headerRow: Number(e.target.value) })
              }
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i + 1}>{i + 1}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {!sheet.remembered && (
        <div className="note ai">
          <p>
            <strong>
              {sheet.layout === 'changed'
                ? 'This sheet is laid out differently from your saved layouts.'
                : 'This is a new Excel layout.'}
            </strong>{' '}
            {props.aiFields.length
              ? 'The AI matched the columns below. Check them, then press Next. After you import, this layout is saved and will not need the AI again.'
              : 'Let the AI match the columns once. After you import, this layout is saved and next time it is matched without the AI. Only the headings and the shape of the values are sent, never names or numbers.'}
          </p>
          {sheet.aiKey ? (
            <button
              className={props.aiFields.length ? '' : 'primary'}
              disabled={!!props.busy}
              aria-busy={props.busy === 'AI is matching…'}
              onClick={props.matchWithAi}
            >
              <Icon name="spark" />
              {props.busy === 'AI is matching…'
                ? 'AI is matching…'
                : props.aiFields.length
                  ? 'Match with AI again'
                  : 'Match with AI'}
            </button>
          ) : (
            <p className="muted small">
              To match with AI, save the AI key in{' '}
              <button className="link" onClick={props.openSettings}>
                Settings, Excel layouts
              </button>
              . You can also match the columns yourself below.
            </p>
          )}
        </div>
      )}
      {ask.length > 0 && (
        <div className="map-group need">
          <h3>Still needed</h3>
          {ask.map(row)}
        </div>
      )}
      <div className="map-group">
        <h3>Matched</h3>
        {found.length ? found.map(row) : <p className="muted">Nothing matched yet.</p>}
      </div>
      {optional.length > 0 && (
        <details className="map-group">
          <summary>Other details the app can use ({optional.length})</summary>
          {optional.map(row)}
        </details>
      )}
      {unused.length > 0 && <p className="muted small">Not used: {unused.join(', ')}</p>}
      {missing.length > 0 && <p className="warn">Still needed: {missing.join(', ')}</p>}
      <ErrorText text={props.error} />
      <div className="actions">
        <button
          className="primary"
          disabled={missing.length > 0 || !!props.busy}
          aria-busy={!!props.busy}
          onClick={props.onNext}
        >
          {props.busy ?? 'Next: preview'}
        </button>
        <button onClick={props.onBack}>Choose another file</button>
      </div>
    </section>
  )
}

function Preview(props: {
  preview: ImportPreview
  done: boolean
  /** A new layout is saved even when no row changes, so it needs no AI next time. */
  layoutSaved: boolean
  onConfirm: () => void
  busy: string | null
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
      <div className="tabs counts">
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
          <button
            className="primary"
            disabled={
              (saving === 0 && (props.layoutSaved || counts.unchanged === 0)) || !!props.busy
            }
            aria-busy={!!props.busy}
            onClick={props.onConfirm}
          >
            {props.busy ??
              (saving === 0
                ? 'Save this layout'
                : `Save ${saving} ${saving === 1 ? 'row' : 'rows'}`)}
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
            <th className="num">EMI</th>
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
              <td className="amt">{rs(d.emiPaise)}</td>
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

export function Import(props: { openSettings: () => void }): React.JSX.Element {
  const [sheet, setSheet] = useState<SheetInfo | null>(null)
  const [aiFields, setAiFields] = useState<string[]>([])
  const [mapping, setMapping] = useState<Mapping>({})
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reset = (): void => {
    setSheet(null)
    setAiFields([])
    setPreview(null)
    setDone(false)
    setError(null)
  }
  // A big sheet takes a few seconds: the button says what is happening meanwhile.
  const [busy, setBusy] = useState<string | null>(null)
  const run = (m: 'import.preview' | 'import.confirm'): void => {
    setError(null)
    setBusy(m === 'import.preview' ? 'Checking rows…' : 'Saving…')
    call(m, { mapping })
      .then((p) => {
        setPreview(p)
        setDone(m === 'import.confirm')
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(null))
  }

  const matchWithAi = (): void => {
    setError(null)
    setBusy('AI is matching…')
    call('import.aiMatch')
      .then((r) => {
        setMapping(r.mapping as Mapping)
        setAiFields(r.fields)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(null))
  }

  const reread = (choice: { sheet: string; headerRow: number }): void => {
    setError(null)
    call('import.reread', choice)
      .then((next) => {
        setSheet(next)
        setMapping(next.mapping as Mapping)
        setAiFields([])
      })
      .catch((e: Error) => setError(e.message))
  }
  const step = !sheet ? 0 : !preview ? 1 : done ? 3 : 2

  return (
    <>
      <Steps at={step} />
      {!sheet && (
        <Choose
          onChosen={(s) => {
            setSheet(s)
            setMapping(s.mapping as Mapping)
            setAiFields([])
          }}
        />
      )}
      {sheet && !preview && (
        <Match
          sheet={sheet}
          mapping={mapping}
          setMapping={setMapping}
          reread={reread}
          aiFields={aiFields}
          matchWithAi={matchWithAi}
          openSettings={props.openSettings}
          onNext={() => run('import.preview')}
          busy={busy}
          onBack={reset}
          error={error}
        />
      )}
      {sheet && preview && (
        <Preview
          preview={preview}
          done={done}
          layoutSaved={sheet.remembered}
          onConfirm={() => run('import.confirm')}
          busy={busy}
          onBack={done ? reset : () => setPreview(null)}
          error={error}
        />
      )}
      <OldDues />
    </>
  )
}
