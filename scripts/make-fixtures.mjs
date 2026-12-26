// Makes the fake sample sheets in tests/fixtures. Every name and number here is made up.
// Run: node scripts/make-fixtures.mjs
import * as XLSX from 'xlsx'
import { mkdirSync, writeFileSync } from 'node:fs'

const dir = 'tests/fixtures'
mkdirSync(dir, { recursive: true })

const serial = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000
}
const dmy = (iso) => iso.split('-').reverse().join('/')
const write = (name, aoa, { dateCols = [], bookType = 'xlsx', title } = {}) => {
  const rows = title ? [[title], [], ...aoa] : aoa
  const ws = XLSX.utils.aoa_to_sheet(rows)
  const headerRow = title ? 2 : 0
  for (let r = headerRow + 1; r < rows.length; r++) {
    for (const c of dateCols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      if (cell && cell.t === 'n') cell.z = 'dd-mmm-yyyy'
    }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
  writeFileSync(`${dir}/${name}`, XLSX.write(wb, { type: 'buffer', bookType, compression: true }))
}

// Columns of the blank sheet.
const HEAD = [
  'Name',
  'Mobile',
  'Asset type',
  'Vehicle number',
  'Monthly EMI',
  'Tenure (months)',
  'Start date',
  'End date',
  'Due date',
  'EMIs paid',
  'Agreement number',
  'Principal',
  'Address'
]

// Tests run with today = 2027-02-01.
const clean = [
  [
    'Asha Demo',
    '9876500001',
    'Car',
    'MH01AA0001',
    5000,
    12,
    '2027-01-05',
    '',
    '',
    '',
    'DEMO-001',
    50000,
    'Lane 1'
  ],
  [
    'Bharat Sample',
    '9876500002',
    'Two-wheeler',
    'MH01AA0002',
    2500,
    24,
    '2026-05-05',
    '',
    '',
    '',
    'DEMO-002',
    '',
    ''
  ],
  [
    'Chitra Test',
    '9876500003',
    'Truck',
    'MH01AA0003',
    5000,
    12,
    '2026-05-05',
    '',
    '',
    6,
    'DEMO-003',
    '',
    ''
  ],
  [
    'Deepak Fake',
    '9876500004',
    'Other',
    '',
    3000,
    10,
    '2026-11-20',
    '',
    25,
    '',
    'DEMO-004',
    '',
    ''
  ],
  [
    'Esha Dummy',
    '9876500005',
    'Car',
    'MH01AA0005',
    7000,
    12,
    '2027-01-05',
    '2028-01-05',
    '',
    '',
    'DEMO-005',
    '',
    ''
  ],
  [
    'Farhan Mock',
    '9876500006',
    'Tractor',
    'MH01AA0006',
    4000,
    36,
    '2025-03-10',
    '',
    '',
    '',
    'DEMO-006',
    '',
    ''
  ],
  [
    'Gita Example',
    '9876500007',
    'Car',
    'MH01AA0007',
    6000,
    12,
    '2026-08-15',
    '',
    '',
    5,
    'DEMO-007',
    '',
    ''
  ],
  [
    'Hari Placeholder',
    '9876500008',
    'Car',
    'MH01AA0008',
    5500,
    12,
    '2026-12-01',
    '',
    '',
    '',
    'DEMO-008',
    '',
    ''
  ],
  [
    'Indu Pretend',
    '9876500009',
    'Two-wheeler',
    'MH01AA0009',
    2000,
    18,
    '2026-02-02',
    '',
    '',
    '',
    'DEMO-009',
    '',
    ''
  ],
  [
    'Jai Notreal',
    '9876500010',
    'Car',
    'MH01AA0010',
    8000,
    12,
    '2026-10-10',
    '',
    '',
    '',
    'DEMO-010',
    '',
    ''
  ]
]
const asDates = (rows) =>
  rows.map((r) => r.map((v, i) => ((i === 6 || i === 7) && v ? serial(v) : v)))
write('clean.xlsx', [HEAD, ...asDates(clean)], { dateCols: [6, 7] })
write('old.xls', [HEAD, ...asDates(clean)], { dateCols: [6, 7], bookType: 'xls' })
write(
  'sample.csv',
  [HEAD, ...clean.map((r) => r.map((v, i) => ((i === 6 || i === 7) && v ? dmy(v) : v)))],
  {
    bookType: 'csv'
  }
)

// A messy export: title rows, odd headers, mobiles stored as numbers, Excel dates, blank and bad rows.
write(
  'messy.xlsx',
  [
    [
      'Sr',
      'Customer Name',
      'Mob No.',
      'Vehicle No',
      'EMI Amt',
      'Period',
      'Loan Date',
      'Overdue',
      'Remarks'
    ],
    [1, 'Kavita Demo', 919876500011, 'mh-02 bb 0011', '5,000', 12, serial('2026-05-05'), 10000, ''],
    [2, 'Lalit Sample', 9876500012, 'MH02BB0012', 4500, 12, serial('2026-09-09'), 0, ''],
    [],
    [3, 'Bad Mobile', 987650001, 'MH02BB0013', 4500, 12, serial('2026-09-09'), '', 'nine digits'],
    [4, 'No Emi', 9876500014, 'MH02BB0014', '', 12, serial('2026-09-09'), '', ''],
    [5, 'Odd Overdue', 9876500015, 'MH02BB0015', 5000, 12, serial('2026-05-05'), 7500, ''],
    [
      6,
      'Kavita Demo',
      919876500011,
      'MH02BB0011',
      5000,
      12,
      serial('2026-05-05'),
      10000,
      'repeat row'
    ]
  ],
  { dateCols: [6], title: 'Demo Finance - customer list' }
)

// Another business's own layout: a summary tab first, title rows, first name and surname,
// a phone column with an unknown header, two numbers in one cell, "5,000/-" amounts,
// "12 months", a first EMI date instead of a start date, and columns that must not be used
// (date of birth, overdue days, outstanding). Tests run with today = 2027-02-01.
{
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Branch summary'],
      ['Branch', 'Loans', 'Collected'],
      ['Pune', 3, 15000]
    ]),
    'Summary'
  )
  const loans = XLSX.utils.aoa_to_sheet([
    ['Demo Motors Finance'],
    ['Loan book as on 31-Jan-2027'],
    [
      'Sr',
      'Loan A/c No',
      'First Name',
      'Surname',
      'Ph / WhatsApp',
      'Date of Birth',
      'Customer ID',
      'Reg. Number',
      'EMI (Rs.)',
      'Period',
      'First EMI Date',
      'Overdue Days',
      'Outstanding',
      'Branch'
    ],
    [
      1,
      'LN-101',
      'Meena',
      'Demo',
      '98765 00101',
      '12/03/1985',
      'C001',
      'MH 12 AB 0101',
      '5,000/-',
      '12 months',
      '10/10/2026',
      45,
      40000,
      'Pune'
    ],
    [
      2,
      'LN-102',
      'Nitin',
      'Sample',
      '9876500102 / 9876500202',
      '01/01/1990',
      'C002',
      'MH12AB0102',
      'Rs. 4,500',
      '24 months',
      '15/11/2026',
      0,
      90000,
      'Pune'
    ],
    [
      3,
      'LN-103',
      'Omkar',
      'Test',
      '+91 98765 00103',
      '05/06/1979',
      'C003',
      'MH12AB0103',
      '6000',
      '2 years',
      '05/01/2027',
      12,
      130000,
      'Nashik'
    ]
  ])
  XLSX.utils.book_append_sheet(wb, loans, 'Loans')
  writeFileSync(`${dir}/other-layout.xlsx`, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
}

// Hindi headings.
write('hindi.xlsx', [
  ['नाम', 'मोबाइल', 'गाड़ी नंबर', 'किस्त', 'अवधि', 'शुरू की तारीख'],
  ['पूजा डेमो', '9876500301', 'MH12CD0301', 3000, 12, '2027-01-07'],
  ['राहुल टेस्ट', '9876500302', 'MH12CD0302', 3500, 18, '2027-01-09']
])

// 5,000 agreements for the speed test.
const big = [HEAD]
for (let i = 0; i < 5000; i++) {
  const start = `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`
  big.push([
    `Customer ${i}`,
    String(9000000000 + i),
    'Car',
    `KA01ZZ${String(i).padStart(4, '0')}`,
    5000,
    12,
    serial(start),
    '',
    '',
    '',
    `BIG-${i}`,
    '',
    ''
  ])
}
write('big.xlsx', big, { dateCols: [6] })
console.log('fixtures written to', dir)
