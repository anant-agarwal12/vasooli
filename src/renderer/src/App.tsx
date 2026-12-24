import { useState } from 'react'
import { call } from './api'
import { useLoad } from './util'
import { Customers } from './pages/Customers'
import { CustomerPage } from './pages/CustomerPage'
import { Settings } from './pages/Settings'
import { Import } from './pages/Import'
import { ThisMonth } from './pages/ThisMonth'
import { Messages } from './pages/Messages'
import type { AppInfo } from '../../shared/api'

const PAGES = ['This month', 'Customers', 'Import', 'Messages', 'Settings'] as const
type Page = (typeof PAGES)[number]

const MODE_LABEL = {
  simulate: 'Simulate: nothing is really sent',
  test: 'Test numbers only',
  live: 'Live sending'
}

const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata'
  })

/** Sending status, always on top: what went today, and anything that needs a person. */
function StatusLine({ info, go }: { info: AppInfo; go: (p: Page) => void }): React.JSX.Element {
  const c = info.today_counts
  const sent = (c.sent ?? 0) + (c.delivered ?? 0) + (c.read ?? 0) + (c.simulated ?? 0)
  const [h, m] = info.sendTime.split(':').map(Number)
  const at = `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`
  return (
    <>
      {info.paused && (
        <div className="banner bad">
          <span>Sending is paused. {info.paused}</span>
          <button onClick={() => call('sending.pause', { paused: false })}>Resume sending</button>
        </div>
      )}
      {info.held > 0 && (
        <div className="banner">
          {info.held} reminders are waiting: sending in {info.mode === 'test' ? 'Test' : 'Live'}{' '}
          mode is not set up yet. Switch to Simulate in Settings, or set up the sender.
        </div>
      )}
      {(c.check_needed ?? 0) + (c.failed ?? 0) > 0 && (
        <div className="banner">
          <span>
            {(c.check_needed ?? 0) + (c.failed ?? 0)} of today&apos;s messages need a look.
          </span>
          <button onClick={() => go('Messages')}>Open messages</button>
        </div>
      )}
      <p className="status muted small">
        Reminders go at {at}.{' '}
        {info.lastRunAt
          ? `Today's run started at ${clock(info.lastRunAt)}.`
          : "Today's run has not started yet."}{' '}
        {sent} sent today{c.queued ? `, ${c.queued} waiting` : ''}.
      </p>
    </>
  )
}

function App(): React.JSX.Element {
  const [page, setPage] = useState<Page>('This month')
  const [customerId, setCustomerId] = useState<number | null>(null)
  const [info] = useLoad(() => call('app.info'), [])

  const go = (p: Page): void => {
    setPage(p)
    setCustomerId(null)
  }
  const openCustomer = (id: number): void => {
    setPage('Customers')
    setCustomerId(id)
  }

  let body: React.JSX.Element
  if (customerId) body = <CustomerPage id={customerId} back={() => setCustomerId(null)} />
  else if (page === 'Customers') body = <Customers open={openCustomer} />
  else if (page === 'Settings') body = <Settings />
  else if (page === 'Import') body = <Import />
  else if (page === 'Messages') body = <Messages />
  else body = <ThisMonth open={openCustomer} />

  return (
    <>
      <header className="top">
        <strong className="brand">Vasooli</strong>
        <nav>
          {PAGES.map((p) => (
            <button key={p} className={p === page ? 'tab on' : 'tab'} onClick={() => go(p)}>
              {p}
            </button>
          ))}
        </nav>
        {info && (
          <button className={`mode ${info.mode}`} onClick={() => go('Settings')}>
            {MODE_LABEL[info.mode]}
          </button>
        )}
      </header>
      <main>
        {info && <StatusLine info={info} go={go} />}
        {!customerId && <h1>{page}</h1>}
        {body}
      </main>
    </>
  )
}

export default App
