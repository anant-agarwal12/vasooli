import { useEffect, useState } from 'react'
import { call } from './api'
import type { AppInfo } from '../../shared/api'

const PAGES = ['This month', 'Customers', 'Import', 'Messages', 'Settings'] as const
type Page = (typeof PAGES)[number]

const MODE_LABEL = {
  simulate: 'Simulate (nothing is really sent)',
  test: 'Test numbers only',
  live: 'Live'
}

function App(): React.JSX.Element {
  const [page, setPage] = useState<Page>('This month')
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    call('app.info').then(setInfo)
  }, [])

  return (
    <>
      <header className="top">
        <strong className="brand">Vasooli</strong>
        <nav>
          {PAGES.map((p) => (
            <button key={p} className={p === page ? 'tab on' : 'tab'} onClick={() => setPage(p)}>
              {p}
            </button>
          ))}
        </nav>
        {info && <span className={`mode ${info.mode}`}>{MODE_LABEL[info.mode]}</span>}
      </header>
      <main>
        <h1>{page}</h1>
        <p className="muted">Coming soon.</p>
      </main>
    </>
  )
}

export default App
