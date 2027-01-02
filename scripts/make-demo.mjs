// Demo sheets for the AI column matching: three files with headings the app does not know.
// 1-first-layout.xlsx    a new layout: the AI matches it once, then it is saved
// 2-same-layout.xlsx     next month, same layout: matched without the AI
// 3-changed-layout.xlsx  the office changed its format: the AI is needed again
// Every row is dated from today, so reminders come up: one EMI due in 3 days, one due today,
// one customer two EMIs behind (an overdue SMS), and one fully paid (no message).
//
// With your own mobiles (they stay on this PC, outside the repository):
//   node scripts/make-demo.mjs 98xxxxxxxx 97xxxxxxxx 96xxxxxxxx 95xxxxxxxx
// Options: --out <folder>  --today YYYY-MM-DD  --fixtures (fake numbers, fixed date, tests/fixtures)
// --video: two sheets for a recording instead. A-three-customers.xlsx (one layout, one customer
// per mobile: due in 3 days, due today, overdue) and B-new-format.xlsx (other headings, one new
// loan for the first mobile, due today, so the AI must match it and a message goes out).
import * as XLSX from 'xlsx'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const fixtures = args.includes('--fixtures')
const indiaToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)
const today = fixtures ? '2027-02-01' : (opt('--today') ?? indiaToday)
const out = fixtures
  ? 'tests/fixtures'
  : (opt('--out') ?? join(homedir(), 'Documents', 'Vasooli demo'))
const given = args.filter((a, i) => /^[+\d][\d\s-]{9,}$/.test(a) && !args[i - 1]?.startsWith('--'))
const mobiles =
  !fixtures && given.length ? given : ['9000000001', '9000000002', '9000000003', '9000000004']
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('--today must be YYYY-MM-DD')

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const addMonths = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}
const serial = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000
}

// Made-up customers. Mobiles are yours when given, else fake; one customer per mobile.
// File numbers carry the date, so sheets made on another day are new agreements, not repeats.
const late = addDays(today, -5)
const tag = today.slice(5).replace('-', '')
const people = [
  {
    no: 'SGF-101',
    name: 'Asha Demo',
    vehicle: 'MH12AB1001',
    type: 'Car',
    emi: 7500,
    months: 24,
    first: addDays(today, 3),
    paid: 0,
    loan: 150000
  },
  {
    no: 'SGF-102',
    name: 'Bharat Demo',
    vehicle: 'MH12CD2002',
    type: 'Bike',
    emi: 2500,
    months: 12,
    first: today,
    paid: 0,
    loan: 27000
  },
  {
    no: 'SGF-103',
    name: 'Chetan Demo',
    vehicle: 'MH12EF3003',
    type: 'Tractor',
    emi: 12000,
    months: 36,
    first: addMonths(late, -1),
    paid: 0,
    loan: 380000
  },
  {
    no: 'SGF-104',
    name: 'Divya Demo',
    vehicle: 'MH12GH4004',
    type: 'Car',
    emi: 6000,
    months: 18,
    first: addMonths(late, -2),
    paid: 3,
    loan: 95000
  }
]
  .slice(0, mobiles.length)
  .map((p, i) => ({ ...p, no: `SGF-${tag}-${i + 1}`, mobile: mobiles[i] }))

function write(name, title, head, rows, dateCols) {
  const aoa = title ? [[title], [], head, ...rows] : [head, ...rows]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const first = title ? 3 : 1
  for (let r = first; r < aoa.length; r++) {
    for (const c of dateCols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      if (cell) cell.z = 'dd-mm-yyyy'
    }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'EMI register')
  writeFileSync(
    join(out, name),
    XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true })
  )
}

mkdirSync(out, { recursive: true })
const headA = [
  'Sr',
  'Grahak',
  'Sampark',
  'Gaadi No.',
  'Gaadi Prakar',
  'Hafta (Rs)',
  'Kul Mahine',
  'Pehli Kisht Tareekh',
  'Kishte Jama',
  'File No.',
  'Loan Amt'
]
const rowA = (p, i, paid = p.paid) => [
  i + 1,
  p.name,
  p.mobile,
  p.vehicle,
  p.type,
  p.emi,
  p.months,
  serial(p.first),
  paid,
  p.no,
  p.loan
]
const title = 'Shree Ganesh Auto Finance - EMI register (demo, made-up customers)'
if (args.includes('--video')) {
  write(
    'A-three-customers.xlsx',
    title,
    headA,
    people.slice(0, 3).map((p, i) => rowA(p, i)),
    [7]
  )
  const [a] = people
  write(
    'B-new-format.xlsx',
    null,
    [
      'Khata No.',
      'Naam',
      'Mob',
      'Vahan Sankhya',
      'Prakar',
      'Masik Kisht',
      'Avadhi',
      'Kisht Shuru',
      'Jama Kishte',
      'Tippani'
    ],
    [
      [
        `SGF-${tag}-5`,
        a.name,
        a.mobile,
        'MH12JK5005',
        'Bike',
        3000,
        12,
        serial(today),
        0,
        'Second loan'
      ]
    ],
    [7]
  )
  console.log(`Video sheets for ${today} written to ${out}`)
  process.exit(0)
}
write(
  '1-first-layout.xlsx',
  title,
  headA,
  people.map((p, i) => rowA(p, i)),
  [7]
)
// Next month the office sends the same layout; Bharat has paid, Asha's vehicle number is corrected.
write(
  '2-same-layout.xlsx',
  title,
  headA,
  people.map((p, i) => {
    const row = rowA(p, i, i === 1 ? 1 : p.paid)
    if (i === 0) row[3] = 'MH12AB1011'
    return row
  }),
  [7]
)
// A new format: other headings, other order, an extra column. Same customers, same file numbers.
const headB = [
  'Khata No.',
  'Naam',
  'Mob',
  'Vahan Sankhya',
  'Prakar',
  'Masik Kisht',
  'Avadhi',
  'Kisht Shuru',
  'Jama Kishte',
  'Tippani'
]
write(
  '3-changed-layout.xlsx',
  null,
  headB,
  people.map((p, i) => [
    p.no,
    p.name,
    p.mobile,
    i === 0 ? 'MH12AB1011' : p.vehicle,
    p.type,
    p.emi,
    p.months,
    serial(p.first),
    i === 1 ? 1 : p.paid,
    ''
  ]),
  [7]
)
console.log(`Demo sheets for ${today} written to ${out}`)
