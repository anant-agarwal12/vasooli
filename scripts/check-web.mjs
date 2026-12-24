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
await page.screenshot({ path: join(process.argv[2] ?? tmpdir(), 'web.png'), fullPage: true })
await browser.close()
app.kill()
