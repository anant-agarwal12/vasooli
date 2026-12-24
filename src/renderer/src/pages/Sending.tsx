import { useState } from 'react'
import { call } from '../api'
import { ErrorText, Field } from '../ui'
import { phone, useLoad } from '../util'
import type { SendMode } from '../../../shared/api'
import { SendingSetup } from './SendingSetup'

const MODES: { mode: SendMode; title: string; text: string }[] = [
  {
    mode: 'simulate',
    title: 'Simulate',
    text: 'Nothing is really sent. Messages appear in the log as "Simulated".'
  },
  {
    mode: 'test',
    title: 'Test numbers only',
    text: 'Real messages, but only to the test numbers below.'
  },
  { mode: 'live', title: 'Live', text: 'Real messages to customers.' }
]

function Mode(): React.JSX.Element | null {
  const [info] = useLoad(() => call('app.info'), [])
  const [goingLive, setGoingLive] = useState<number | null>(null)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!info) return null
  const set = (mode: SendMode, typed = ''): void => {
    setError(null)
    call('mode.set', { mode, confirm: typed })
      .then(() => {
        setGoingLive(null)
        setConfirm('')
      })
      .catch((e: Error) => setError(e.message))
  }
  return (
    <section className="card">
      <h2>Sending mode</h2>
      <div className="rows">
        {MODES.map((m) => (
          <label key={m.mode} className="check">
            <input
              type="radio"
              checked={info.mode === m.mode}
              onChange={() =>
                m.mode === 'live'
                  ? call('mode.liveCount').then((r) => setGoingLive(r.people))
                  : set(m.mode)
              }
            />
            <strong>{m.title}</strong> <span className="muted">{m.text}</span>
          </label>
        ))}
      </div>
      {goingLive !== null && info.mode !== 'live' && (
        <form
          className="warn"
          onSubmit={(e) => {
            e.preventDefault()
            set('live', confirm)
          }}
        >
          <p>
            <strong>{goingLive} customers</strong> will get a real message today. Type{' '}
            <strong>LIVE</strong> to switch.
          </p>
          <div className="inline">
            <input autoFocus value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <button
              className="primary"
              type="submit"
              disabled={confirm.trim().toUpperCase() !== 'LIVE'}
            >
              Switch to live
            </button>
            <button type="button" className="link" onClick={() => setGoingLive(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <ErrorText text={error} />
      <div className="actions">
        <button onClick={() => call('sending.pause', { paused: !info.paused })}>
          {info.paused ? 'Resume sending' : 'Pause all sending'}
        </button>
      </div>
    </section>
  )
}

function TestNumbers(): React.JSX.Element {
  const [list] = useLoad(() => call('testNumbers.list'), [])
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const test = (channel: 'whatsapp' | 'sms', id: number): void => {
    setError(null)
    call('sending.test', { channel, testNumberId: id })
      .then(() =>
        setSent('Test message added. It goes within a minute, between 8 am and 7 pm. See Messages.')
      )
      .catch((e: Error) => setError(e.message))
  }
  return (
    <section className="card">
      <h2>Test numbers</h2>
      <p className="muted">
        Phones whose owners agreed to get test messages. In Test mode, nobody else gets anything.
      </p>
      {list && list.length > 0 && (
        <table>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td>{phone(t.mobile)}</td>
                <td className="actions tight">
                  <button onClick={() => test('whatsapp', t.id)}>Test WhatsApp</button>
                  <button onClick={() => test('sms', t.id)}>Test SMS</button>
                  <button className="link" onClick={() => call('testNumbers.remove', { id: t.id })}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form
        className="grid"
        onSubmit={(e) => {
          e.preventDefault()
          call('testNumbers.add', { name, mobile })
            .then(() => {
              setName('')
              setMobile('')
              setError(null)
            })
            .catch((err: Error) => setError(err.message))
        }}
      >
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Mobile">
          <input value={mobile} onChange={(e) => setMobile(e.target.value)} />
        </Field>
        <div className="field end">
          <button type="submit">Add test number</button>
        </div>
      </form>
      {sent && <p className="muted">{sent}</p>}
      <ErrorText text={error} />
    </section>
  )
}

export function Sending(): React.JSX.Element {
  return (
    <>
      <Mode />
      <SendingSetup />
      <TestNumbers />
    </>
  )
}
