// Phase 4 check by hand, automated: send time two minutes ahead, window closed, simulated messages
// appear in the log. Then a message left "sending" by a crash becomes "check needed" on restart.
// Runs on a throwaway data folder in Simulate mode. Nothing is really sent.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const data = mkdtempSync(join(tmpdir(), 'vasooli-check-'))
const launch = () =>
  electron.launch({ args: ['.'], env: { ...process.env, VASOOLI_USER_DATA: data } })
const ist = (d) => new Date(d.getTime() + 330 * 60000).toISOString()
const call = (page, method, input) =>
  page.evaluate(([m, i]) => window.api.call(m, i), [method, input])

let app = await launch()
let page = await app.firstWindow()
const today = ist(new Date()).slice(0, 10)
const [y, m, d] = today.split('-').map(Number)
const start = new Date(Date.UTC(y, m - 2, d)).toISOString().slice(0, 10) // one month ago: first EMI is today
const settings = (await call(page, 'reminders.get')).data.settings
const at = ist(new Date(Date.now() + 2 * 60000)).slice(11, 16)
console.log('today', today, '| first EMI start', start, '| send time set to', at)
console.log(
  'save settings:',
  (await call(page, 'reminders.save', { ...settings, sendTime: at })).ok
)
const r1 = await call(page, 'customers.save', {
  name: 'Test Kumar',
  mobile: '9876543210',
  address: '',
  notes: ''
})
await call(page, 'agreements.create', {
  customerId: r1.data.id,
  assetType: 'Other',
  vehicleNo: '',
  emiPaise: '5000',
  startDate: start,
  tenureMonths: '12'
})

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
await page.waitForTimeout(500)
const visible = await app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().map((w) => w.isVisible())
)
console.log('window visible after close:', visible, '(app still running)')

console.log('waiting about 3 minutes for the timer...')
await page.waitForTimeout(185000)
const log = (await call(page, 'messages.list', { date: '', status: '', q: '' })).data
console.log('now (India):', ist(new Date()).slice(11, 16))
console.log(
  'log:',
  log.map((x) => `${x.kind} ${x.channel} ${x.status} sent_at=${x.sentAt}`)
)
await app.close()

// Crash during a send, simulated: leave the message as "sending", as a killed app would.
const db = new DatabaseSync(join(data, 'vasooli.db'))
db.prepare("UPDATE messages SET status = 'sending'").run()
db.close()
app = await launch()
page = await app.firstWindow()
await page.waitForTimeout(1500)
const after = (await call(page, 'messages.list', { date: '', status: '', q: '' })).data
console.log(
  'after restart:',
  after.map((x) => `${x.status}: ${x.error}`)
)
console.log('messages in total after restart:', after.length)
await app.close()
