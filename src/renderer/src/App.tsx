import { useState } from 'react'
import { call } from './api'
import { useLoad } from './util'
import { Customers } from './pages/Customers'
import { CustomerPage } from './pages/CustomerPage'
import { Settings } from './pages/Settings'
import { Import } from './pages/Import'
import { ThisMonth } from './pages/ThisMonth'

const PAGES = ['This month', 'Customers', 'Import', 'Messages', 'Settings'] as const
type Page = (typeof PAGES)[number]

const MODE_LABEL = {
  simulate: 'Simulate: nothing is really sent',
  test: 'Test numbers only',
  live: 'Live'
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
  else if (page === 'This month') body = <ThisMonth open={openCustomer} />
  else body = <p className="muted">Coming soon.</p>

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
        {info && <span className={`mode ${info.mode}`}>{MODE_LABEL[info.mode]}</span>}
      </header>
      <main>
        {!customerId && <h1>{page}</h1>}
        {body}
      </main>
    </>
  )
}

export default App
