// Rehearsal of the demo video, in Simulate mode on a throwaway data folder, with a fake Gemini
// server on this PC. Nothing is sent anywhere. Uses `make-demo.mjs --video` with fake numbers.
// Run after a build: node scripts/check-video.mjs [--big]
import { chromium } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import electronPath from 'electron'

const sheets = mkdtempSync(join(tmpdir(), 'vasooli-video-'))
const big = process.argv.includes('--big')
execFileSync(process.execPath, [
  'scripts/make-demo.mjs',
  big ? '--big' : '--video',
  '--out',
  sheets
])
const [fileA, fileB] = big
  ? ['A-big-register.xlsx', 'B-big-new-format.xlsx']
  : ['A-three-customers.xlsx', 'B-new-format.xlsx']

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

const data = mkdtempSync(join(tmpdir(), 'vasooli-video-data-'))
const port = 5297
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
await page.goto(url)
await page.getByText('Welcome to Vasooli').waitFor()
await page.getByLabel('Company name').fill('Shree Ganesh Auto Finance')
await page.getByLabel('Phone shown in messages').fill('98765 00000')
await page.getByRole('button', { name: 'Save' }).first().click()
await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.getByRole('tab', { name: 'Excel layouts' }).click()
await page.getByLabel('AI key (Gemini API key)').fill('AIza-fake-key-for-the-check')
await page.getByRole('button', { name: 'Save key' }).first().click()
await page.getByText('Key saved').waitFor()

const messages = () => {
  const db = new DatabaseSync(join(data, 'vasooli.db'), { readOnly: true })
  const rows = db.prepare('SELECT kind, channel, status, mobile FROM messages ORDER BY id').all()
  db.close()
  return rows.map((r) => `${r.kind}/${r.channel}/${r.status}/${String(r.mobile).slice(-1)}`)
}
const importWithAi = async (name) => {
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const done = page.getByRole('button', { name: 'Import another file' })
  if (await done.isVisible()) await done.click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose file/ }).click()
  await (await chooser).setFiles(join(sheets, name))
  await page.getByRole('button', { name: /Match with AI/ }).click()
  await page.getByText('Matched by AI. Please check.').first().waitFor()
  await page.getByRole('button', { name: 'Next: preview' }).click()
  await page.getByText('Check before saving').waitFor()
  await page.getByRole('button', { name: /^Save \d+ rows?$/ }).click()
  await page.getByText('Import finished').waitFor()
}
const settle = async (n) => {
  for (let i = 0; i < 40 && messages().length < n; i++) await wait(250)
  await wait(1000)
  return messages()
}

await importWithAi(fileA)
const a = await settle(3)
console.log('sheet A, AI calls =', calls.length, '| messages:', big ? a.length : a)
await importWithAi(fileB)
const b = await settle(a.length + 1)
console.log('sheet B, AI calls =', calls.length, '| messages:', big ? b.length : b.slice(a.length))
await browser.close()
app.kill()
ai.close()
process.exit(0)
