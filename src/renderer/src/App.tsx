import { useState } from 'react'
import { call } from './api'
import { useLoad } from './util'
import { Customers } from './pages/Customers'
import { CustomerPage } from './pages/CustomerPage'
import { CompanyDetails, Settings, type Part } from './pages/Settings'
import { SendNow } from './pages/Messages'
import { Icon, type IconName } from './ui'
import { Import } from './pages/Import'
import { ThisMonth } from './pages/ThisMonth'
import { Messages } from './pages/Messages'
import type { AppInfo } from '../../shared/api'

const PAGES = ['This month', 'Customers', 'Import', 'Messages', 'Settings'] as const
const PAGE_ICON: Record<(typeof PAGES)[number], IconName> = {
  'This month': 'month',
  Customers: 'customers',
  Import: 'import',
  Messages: 'messages',
  Settings: 'settings'
}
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
function StatusLine(props: {
  info: AppInfo
  go: (p: Page, part?: Part) => void
}): React.JSX.Element {
  const { info, go } = props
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
      {info.waiting.notSetUp > 0 && (
        <div className="banner">
          <span>
            {info.waiting.notSetUp} reminders are waiting: sending is not set up for this mode yet.
          </span>
          <button onClick={() => go('Settings')}>Set up sending</button>
        </div>
      )}
      {info.waiting.noTemplate > 0 && (
        <div className="banner">
          <span>
            {info.waiting.noTemplate} reminders are waiting for a template ID. Add it in Settings,
            under Reminders.
          </span>
          <button onClick={() => go('Settings', 'Reminders')}>Add template IDs</button>
        </div>
      )}
      {info.waiting.overLimit > 0 && (
        <div className="banner">
          Today&apos;s WhatsApp limit is reached. {info.waiting.overLimit} reminders are not sent
          today.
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
        {sent} sent today{c.queued ? `, ${c.queued} waiting` : ''}. <SendNow compact />
      </p>
    </>
  )
}

function App(): React.JSX.Element {
  const [page, setPage] = useState<Page>('This month')
  const [customerId, setCustomerId] = useState<number | null>(null)
  const [part, setPart] = useState<Part>('Sending')
  const [info] = useLoad(() => call('app.info'), [])

  const go = (p: Page, settingsPart: Part = 'Sending'): void => {
    setPage(p)
    setPart(settingsPart)
    setCustomerId(null)
  }
  const openCustomer = (id: number): void => {
    setPage('Customers')
    setCustomerId(id)
  }

  if (info?.needsSetup) {
    return (
      <div className="shell setup">
        <header className="side">
          <p className="wordmark big">
            Vasooli <span lang="hi">वसूली</span>
          </p>
          <p className="lead">
            EMI reminders that go out on time, and a clear list of who has paid.
          </p>
        </header>
        <main>
          <h1>Welcome to Vasooli</h1>
          <p className="muted">
            Enter your company details to start. You can change them later in Settings.
          </p>
          <CompanyDetails />
        </main>
      </div>
    )
  }

  let body: React.JSX.Element
  if (customerId)
    body = (
      <CustomerPage
        id={customerId}
        back={() => setCustomerId(null)}
        status={info && <StatusLine info={info} go={go} />}
      />
    )
  else if (page === 'Customers') body = <Customers open={openCustomer} />
  else if (page === 'Settings') body = <Settings part={part} setPart={setPart} />
  else if (page === 'Import') body = <Import openSettings={() => go('Settings', 'Excel layouts')} />
  else if (page === 'Messages') body = <Messages />
  else body = <ThisMonth open={openCustomer} go={go} />

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="side">
        <p className="wordmark">
          Vasooli <span lang="hi">वसूली</span>
        </p>
        <nav>
          {PAGES.map((p) => (
            <button
              key={p}
              className={p === page ? 'nav on' : 'nav'}
              aria-current={p === page ? 'page' : undefined}
              onClick={() => go(p)}
            >
              <Icon name={PAGE_ICON[p]} />
              {p}
            </button>
          ))}
        </nav>
        {info?.companyName && <p className="company">{info.companyName}</p>}
        {info && (
          <button className={`mode ${info.mode}`} onClick={() => go('Settings')}>
            {MODE_LABEL[info.mode]}
          </button>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        {!customerId && <h1>{page}</h1>}
        {info && !customerId && <StatusLine info={info} go={go} />}
        {body}
      </main>
    </div>
  )
}

export default App
