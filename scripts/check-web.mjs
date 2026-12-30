// Runs Vasooli as a website on a throwaway data folder and drives it in Microsoft Edge:
// first-run, add a customer, import a sheet, export, and the token protection.
// Simulate mode only. Nothing is really sent.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electronPath from 'electron'

const data = mkdtempSync(join(tmpdir(), 'vasooli-web-'))
const port = 5299
const url = `http://127.0.0.1:${port}/`
const app = spawn(electronPath, ['.', '--web', '--hidden'], {
  env: { ...process.env, VASOOLI_USER_DATA: data, VASOOLI_PORT: String(port) },
  stdio: 'ignore'
})
process.on('exit', () => app.kill()) // also when a step fails
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 40; i++) {
  try {
    await fetch(url)
    break
  } catch {
    await wait(250)
  }
}

console.log('no token:', (await fetch(`${url}api`, { method: 'POST', body: '{}' })).status)
const http = await import('node:http')
const status = await new Promise((resolve) =>
  http
    .get({ host: '127.0.0.1', port, path: '/', headers: { host: `evil.example:${port}` } }, (r) => {
      r.resume()
      resolve(r.statusCode)
    })
    .on('error', () => resolve('error'))
)
console.log('wrong host:', status)

const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage()
page.setDefaultTimeout(8000)
page.on('pageerror', (e) => console.log('[page error]', e.message))

await page.goto(url)
await page.getByText('Welcome to Vasooli').waitFor()
await page.getByLabel('Company name').fill('Test Finance')
await page.getByLabel('Phone shown in messages').fill('98765 00000')
await page.getByRole('button', { name: 'Save' }).first().click()
await page.getByRole('button', { name: 'Customers', exact: true }).click()
await page.getByRole('button', { name: 'Add customer' }).click()
await page.getByLabel('Name').fill('Ramesh Test')
await page.getByLabel('Mobile', { exact: true }).fill('98765 43210')
await page.getByRole('button', { name: 'Save' }).click()
await page.getByRole('button', { name: 'Add agreement' }).waitFor()
console.log('customer page: true')

await page.getByRole('button', { name: 'Import', exact: true }).click()
const chooser = page.waitForEvent('filechooser')
await page
  .getByRole('button', { name: /Choose/ })
  .first()
  .click()
await (await chooser).setFiles('tests/fixtures/messy.xlsx')
await page
  .getByText(/messy\.xlsx/)
  .first()
  .waitFor()
console.log('import opened the sheet: true')

// Another business's layout: data on the second tab, unknown phone header, first EMI date.
await page.getByRole('button', { name: 'Choose another file' }).click()
const chooser2 = page.waitForEvent('filechooser')
await page.getByRole('button', { name: /Choose file/ }).click()
await (await chooser2).setFiles('tests/fixtures/other-layout.xlsx')
await page.getByText('Found by its values. Please check.').waitFor()
await page.screenshot({ path: join(process.argv[2] ?? tmpdir(), 'web-match.png'), fullPage: true })
console.log('other layout: data tab picked:', await page.getByLabel('Sheet').inputValue())
await page.getByRole('button', { name: 'Next: preview' }).click()
await page.getByRole('button', { name: 'Save 3 rows' }).click()
await page.getByText('Import finished').waitFor()
console.log('other layout: 3 agreements imported: true')

await page.getByRole('button', { name: 'Messages', exact: true }).click()
// The export button: the page fetches the file once, then the link stops working.
const token = await page.evaluate(
  () => document.querySelector('meta[name="vasooli-token"]').content
)
const offered = await page.evaluate(() => {
  const seen = []
  const click = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () {
    seen.push(this.getAttribute('href'))
    click.call(this)
  }
  window.__seen = seen
})
void offered
await page.getByRole('button', { name: 'Export to Excel' }).click()
await wait(1500)
const href = (await page.evaluate(() => window.__seen))[0]
console.log('export link offered:', !!href)
const again = await fetch(new URL(href, url))
await again.arrayBuffer()
console.log('browser fetched it (link now used up):', again.status === 404)
// The same export again, fetched in the page, to check the file itself
const file = await page.evaluate(async (t) => {
  const r = await (
    await fetch('/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-vasooli-token': t },
      body: JSON.stringify({ method: 'messages.export', input: { date: '', status: '', q: '' } })
    })
  ).json()
  const f = await fetch(`/download/${r.download}?token=${t}`)
  return {
    disposition: f.headers.get('content-disposition'),
    bytes: (await f.arrayBuffer()).byteLength
  }
}, token)
console.log('export file:', file.disposition, file.bytes, 'bytes')

// Settings opens many lists at once. Each button must update the page at once, with no
// switching away and back (the old bug: one event stream per list used up the connections).
const quick = { timeout: 3000 }
await page.getByRole('button', { name: 'Settings', exact: true }).click()
const tests = page.locator('section', { has: page.getByRole('heading', { name: 'Test numbers' }) })
await tests.getByLabel('Name').fill('Me')
await tests.getByLabel('Mobile').fill('98765 11111')
await tests.getByRole('button', { name: 'Add test number' }).click()
await tests.getByText('Me', { exact: true }).waitFor(quick)
console.log('settings: test number shows at once: true')
await page.getByLabel(/Test numbers only/).click()
await page
  .locator('header')
  .getByText(/Test numbers only/)
  .waitFor(quick)
console.log('settings: mode badge updates at once: true')
await page.getByRole('button', { name: 'Pause all sending' }).click()
await page.getByRole('button', { name: 'Resume sending' }).first().waitFor(quick)
await page.getByRole('button', { name: 'Resume sending' }).first().click()
await page.getByRole('button', { name: 'Pause all sending' }).waitFor(quick)
console.log('settings: pause and resume update at once: true')

// Every page and every Settings tab opens without a page error.
for (const part of ['Reminders', 'Company', 'Asset types', 'Excel layouts', 'Backup', 'Sending']) {
  await page.getByRole('tab', { name: part }).click()
  await page.locator('main .card').first().waitFor(quick)
}
for (const p of ['This month', 'Customers', 'Import', 'Messages', 'Settings']) {
  await page.getByRole('button', { name: p, exact: true }).click()
  await page.locator('main h1', { hasText: p }).waitFor(quick)
}
console.log('every page and settings tab opens: true')

// Saving shows a note, and restoring a backup asks in the page first; Cancel changes nothing.
await page.getByRole('tab', { name: 'Company' }).click()
await page.getByRole('button', { name: 'Save' }).click()
await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor(quick)
console.log('saving shows "Saved": true')
await page.getByRole('tab', { name: 'Backup' }).click()
await page.getByRole('button', { name: 'Restore' }).first().click()
const dialog = page.locator('dialog.confirm')
await dialog.getByRole('heading').waitFor(quick)
await page.waitForTimeout(400) // let the dialog finish appearing
await page.screenshot({ path: join(process.argv[2] ?? tmpdir(), 'web-dialog.png') })
await dialog.getByRole('button', { name: 'Cancel' }).click()
await dialog.waitFor({ state: 'detached', timeout: 3000 })
console.log('restore asks first, cancel closes: true')
await page.screenshot({ path: join(process.argv[2] ?? tmpdir(), 'web.png'), fullPage: true })
await page.setViewportSize({ width: 760, height: 900 })
await page.getByRole('button', { name: 'This month', exact: true }).click()
await page.getByRole('button', { name: /^All \d+/ }).click()
await page.screenshot({ path: join(process.argv[2] ?? tmpdir(), 'web-narrow.png'), fullPage: true })
await browser.close()
app.kill()
