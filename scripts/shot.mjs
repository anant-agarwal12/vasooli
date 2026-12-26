// Opens the built app on a throwaway data folder, runs a few steps and saves screenshots.
// Usage: node scripts/shot.mjs <out-dir>
import { _electron as electron } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv[2] ?? 'shots'
const data = mkdtempSync(join(tmpdir(), 'vasooli-shot-'))
const app = await electron.launch({ args: ['.'], env: { ...process.env, VASOOLI_USER_DATA: data } })
const page = await app.firstWindow()
page.setDefaultTimeout(5000)
await page.setViewportSize({ width: 1100, height: 760 })
// Long pages: grow the window to the page's height for one shot, so nothing is stitched.
const shot = async (name) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.setViewportSize({ width: 1100, height: Math.max(760, height) })
  await page.screenshot({ path: join(out, `${name}.png`) })
  await page.setViewportSize({ width: 1100, height: 760 })
}

// First run: the welcome screen asks for the company before anything else.
await page.getByText('Welcome to Vasooli').waitFor()
await shot('welcome')
await page.getByLabel('Company name').fill('Test Finance')
await page.getByLabel('Phone shown in messages').fill('98765 00000')
await page.getByRole('button', { name: 'Save' }).first().click()
await page.getByRole('button', { name: 'Customers', exact: true }).waitFor()

await page.getByRole('button', { name: 'Customers', exact: true }).click()
await page.getByRole('button', { name: 'Add customer' }).click()
await page.getByLabel('Name').fill('Ramesh Test')
await page.getByLabel('Mobile', { exact: true }).fill('98765 43210')
await page.getByRole('button', { name: 'Save' }).click()
await page.getByRole('button', { name: 'Add agreement' }).click()
await page.getByLabel('Vehicle number').fill('MH 12 AB 1234')
await page.getByLabel('Monthly EMI (₹)').fill('5000')
await page.getByLabel('Start date', { exact: true }).fill('2026-05-05')
await page.getByLabel('Tenure (months)').fill('12')
await page.waitForTimeout(600)
await shot('agreement-form')
await page.getByRole('button', { name: 'Save' }).click()
await page.waitForTimeout(300)
await shot('customer')
await page.getByRole('button', { name: 'Customers', exact: true }).click()
await shot('customers')
// Import the messy fixture, with the file dialog stubbed
const fixture = join(process.cwd(), 'tests/fixtures/messy.xlsx')
await app.evaluate(({ dialog }, path) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
}, fixture)
await page.getByRole('button', { name: 'Import', exact: true }).click()
await page.getByRole('button', { name: 'Choose file' }).click()
await page.getByRole('button', { name: 'Next: preview' }).waitFor()
await shot('import-match')
await page.getByRole('button', { name: 'Next: preview' }).click()
await page.getByRole('button', { name: /^Save \d+ rows?$/ }).waitFor()
await shot('import-preview')
await page.getByRole('button', { name: /^New:/ }).click()
await page.getByRole('button', { name: /^Save \d+ rows?$/ }).click()
await page.getByText('Import finished').waitFor()
await page.waitForTimeout(300)
await shot('import-done')

await page.getByRole('button', { name: 'This month', exact: true }).click()
await page.getByRole('button', { name: /^All \d+/ }).click()
await page.waitForTimeout(300)
await shot('this-month')
await page.getByRole('button', { name: 'Settings', exact: true }).click()
for (const part of ['Sending', 'Company', 'Asset types', 'Backup', 'Reminders']) {
  await page.getByRole('tab', { name: part }).click()
  await page.waitForTimeout(400)
  await shot(`settings-${part.toLowerCase().replace(/\s+/g, '-')}`)
}
await page.getByText('Next 7 days with these settings').waitFor()

// Tick Kavita's overdue EMIs and check she leaves the 7-day preview
const before = await page.locator('.preview').innerText()
await page.getByRole('button', { name: 'This month', exact: true }).click()
await page.getByRole('button', { name: /^Overdue \d+/ }).click()
for (let i = 0; i < 2; i++) {
  await page.getByRole('button', { name: 'Received', exact: true }).first().click()
  await page.waitForTimeout(300)
}
await page.getByRole('button', { name: /^All \d+/ }).click()
await shot('this-month-ticked')
await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.getByRole('tab', { name: 'Reminders' }).click()
await page.getByText('Next 7 days with these settings').waitFor()
await page.waitForTimeout(800)
const after = await page.locator('.preview').innerText()
console.log(
  'Kavita in preview before tick:',
  before.includes('Kavita'),
  '| after tick:',
  after.includes('Kavita')
)

for (const name of process.argv.slice(3)) {
  await page.getByRole('button', { name, exact: true }).first().click()
  await page.waitForTimeout(300)
  await shot(name.toLowerCase().replace(/\s+/g, '-'))
}
await app.close()
console.log('screenshots in', out)
