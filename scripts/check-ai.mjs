// End-to-end check of AI column matching, with a fake Gemini server on this PC.
// Runs Vasooli as a website on a throwaway data folder, in Simulate mode. Nothing is sent
// anywhere: the AI address points at the fake server and no real key is used.
// Run after a build: node scripts/check-ai.mjs [folder for screenshots]
import { chromium } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electronPath from 'electron'

const shots = process.argv[2] ?? tmpdir()
const sheets = mkdtempSync(join(tmpdir(), 'vasooli-demo-'))
execFileSync(process.execPath, ['scripts/make-demo.mjs', '--out', sheets])

// The fake Gemini: matches by heading, like a good answer would, and keeps what it was sent.
const FIELD = {
  Grahak: 'name',
  Naam: 'name',
  Sampark: 'mobile',
  Mob: 'mobile',
  'Gaadi No.': 'vehicleNo',
  'Vahan Sankhya': 'vehicleNo',
  'Gaadi Prakar': 'assetType',
  Prakar: 'assetType',
  'Hafta (Rs)': 'emi',
  'Masik Kisht': 'emi',
  'Kul Mahine': 'tenure',
  Avadhi: 'tenure',
  'Pehli Kisht Tareekh': 'firstEmiDate',
  'Kisht Shuru': 'firstEmiDate',
  'Kishte Jama': 'emisPaid',
  'Jama Kishte': 'emisPaid',
  'File No.': 'agreementNo',
  'Khata No.': 'agreementNo',
  'Loan Amt': 'principal'
}
const calls = []
const ai = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    calls.push({ key: req.headers['x-goog-api-key'], body })
    const prompt = JSON.parse(body).contents[0].parts[0].text
    const columns = JSON.parse(prompt.split('Sheet columns:\n')[1].split('\n\n')[0])
    const matches = columns
      .filter((c) => FIELD[c.heading])
      .map((c) => ({ field: FIELD[c.heading], column: c.column }))
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        candidates: [
          { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ matches }) }] } }
        ]
      })
    )
  })
})
await new Promise((r) => ai.listen(0, '127.0.0.1', r))
const aiUrl = `http://127.0.0.1:${ai.address().port}/v1beta/models`

const data = mkdtempSync(join(tmpdir(), 'vasooli-ai-'))
const port = 5298
const url = `http://127.0.0.1:${port}/`
const app = spawn(electronPath, ['.', '--web', '--hidden'], {
  env: {
    ...process.env,
    VASOOLI_USER_DATA: data,
    VASOOLI_PORT: String(port),
    VASOOLI_GEMINI_URL: aiUrl
  },
  stdio: 'ignore'
})
process.on('exit', () => app.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 40; i++) {
  try {
    await fetch(url)
    break
  } catch {
    await wait(250)
  }
}

const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } })
page.setDefaultTimeout(8000)
page.on('pageerror', (e) => console.log('[page error]', e.message))
const shot = async (name) => {
  const h = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.setViewportSize({ width: 1100, height: h })
  await page.screenshot({ path: join(shots, name) })
  await page.setViewportSize({ width: 1100, height: 760 })
}

await page.goto(url)
await page.getByText('Welcome to Vasooli').waitFor()
await page.getByLabel('Company name').fill('Shree Ganesh Auto Finance')
await page.getByLabel('Phone shown in messages').fill('98765 00000')
await page.getByRole('button', { name: 'Save' }).first().click()

const open = async (name) => {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const back = page.getByRole('button', { name: 'Choose another file' })
  if (await back.isVisible()) await back.click()
  const done = page.getByRole('button', { name: 'Import another file' })
  if (await done.isVisible()) await done.click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose file/ }).click()
  await (await chooser).setFiles(join(sheets, name))
  await page.getByText(name).first().waitFor()
}
const importAll = async () => {
  await page.getByRole('button', { name: 'Next: preview' }).click()
  await page.getByText('Check before saving').waitFor()
  await page.getByRole('button', { name: /^Save (\d+ rows?|this layout)$/ }).click()
  await page.getByText('Import finished').waitFor()
}

// No key yet: the page says where to put it.
await open('1-first-layout.xlsx')
await page.getByText('This is a new Excel layout.').waitFor()
await page.getByRole('button', { name: 'Settings, Excel layouts' }).click()
await page.getByLabel('AI key (Gemini API key)').fill('AIza-fake-key-for-the-check')
await page.getByRole('button', { name: 'Save key' }).first().click()
await page.getByText('Key saved').waitFor()
console.log('key saved in Settings, Excel layouts: true')

// 1. A new layout: one AI call, every match flagged for checking.
await open('1-first-layout.xlsx')
await page.getByRole('button', { name: 'Match with AI' }).click()
await page.getByText('Matched by AI. Please check.').first().waitFor()
await shot('import-ai-match.png')
console.log('first layout: matched by AI, calls =', calls.length)
await page.getByRole('button', { name: 'Next: preview' }).click()
await page.getByText('Check before saving').waitFor()
const reminders = await page.getByText(/reminders? today/).count()
console.log('first layout: rows with a reminder today =', reminders)
await page.getByRole('button', { name: /^Save (\d+ rows?|this layout)$/ }).click()
await page.getByText('Import finished').waitFor()
console.log('first layout: imported: true')

// 2. Same layout next month: no AI call.
await open('2-same-layout.xlsx')
await page.getByText('Using your saved layout for this sheet. No AI call needed.').waitFor()
await shot('import-saved-layout.png')
await importAll()
console.log('same layout: no AI call, calls =', calls.length)

// 3. A changed format: the AI is needed again; the same customers are found, none new.
await open('3-changed-layout.xlsx')
await page.getByText('This sheet is laid out differently from your saved layouts.').waitFor()
await page.getByRole('button', { name: 'Match with AI' }).click()
await page.getByText('Matched by AI. Please check.').first().waitFor()
await page.getByRole('button', { name: 'Next: preview' }).click()
await page.getByText('Check before saving').waitFor()
const newTab = await page.getByRole('button', { name: /^New/ }).first().textContent()
console.log('changed layout: AI again, calls =', calls.length, '| tab:', newTab?.trim())
await page.getByRole('button', { name: /^Save (\d+ rows?|this layout)$/ }).click()
await page.getByText('Import finished').waitFor()
await open('3-changed-layout.xlsx')
await page.getByText('Using your saved layout for this sheet. No AI call needed.').waitFor()
console.log('changed layout saved, next time no AI: calls =', calls.length)

await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.getByRole('tab', { name: 'Excel layouts' }).click()
await page.getByText('Saved layouts').waitFor()
console.log('saved layouts listed:', await page.locator('main table tbody tr').count())
await shot('settings-excel-layouts.png')

const sent = calls.map((c) => c.body).join('\n')
const leaked = ['Asha', 'Demo', '9000000001', 'MH12AB1001', 'SGF-'].filter((s) => sent.includes(s))
console.log('nothing private sent to the AI:', leaked.length === 0, leaked)
console.log(
  'key reached the AI server:',
  calls.every((c) => c.key === 'AIza-fake-key-for-the-check')
)
await browser.close()
app.kill()
ai.close()
