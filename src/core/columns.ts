// Matching a sheet's columns to the app's fields (I2). Pure logic: no file reading here.

export const FIELDS = [
  {
    key: 'name',
    label: 'Name',
    required: true,
    words: [
      'name',
      'customer',
      'customername',
      'borrower',
      'borrowername',
      'partyname',
      'hirer',
      'hirername',
      'clientname'
    ]
  },
  {
    key: 'mobile',
    label: 'Mobile',
    required: true,
    words: [
      'mobile',
      'mobileno',
      'mobilenumber',
      'mob',
      'mobno',
      'phone',
      'phoneno',
      'contact',
      'contactno',
      'cell',
      'whatsapp'
    ]
  },
  {
    key: 'altMobile',
    label: 'Second mobile',
    required: false,
    words: ['secondmobile', 'altmobile', 'alternatemobile', 'mobile2', 'phone2', 'othermobile']
  },
  {
    key: 'assetType',
    label: 'Asset type',
    required: false,
    words: ['assettype', 'asset', 'vehicletype', 'type', 'product']
  },
  {
    key: 'vehicleNo',
    label: 'Vehicle number',
    required: false,
    words: [
      'vehiclenumber',
      'vehicleno',
      'vehicle',
      'regno',
      'registrationno',
      'registrationnumber',
      'vehicleregno'
    ]
  },
  {
    key: 'emi',
    label: 'Monthly EMI',
    required: true,
    words: [
      'monthlyemi',
      'emi',
      'emiamount',
      'emiamt',
      'installment',
      'instalment',
      'installmentamount',
      'monthlyinstallment'
    ]
  },
  {
    key: 'tenure',
    label: 'Tenure (months)',
    required: false,
    words: [
      'tenuremonths',
      'tenure',
      'period',
      'months',
      'noofemis',
      'noofinstallments',
      'totalemis'
    ]
  },
  {
    key: 'startDate',
    label: 'Start date',
    required: true,
    words: [
      'startdate',
      'start',
      'loandate',
      'agreementdate',
      'disbursaldate',
      'disbursementdate',
      'date'
    ]
  },
  {
    key: 'endDate',
    label: 'End date',
    required: false,
    words: ['enddate', 'end', 'maturitydate', 'closingdate', 'lastemidate']
  },
  {
    key: 'dueDate',
    label: 'Due date',
    required: false,
    words: ['duedate', 'dueday', 'emidate', 'emiduedate', 'due']
  },
  {
    key: 'emisPaid',
    label: 'EMIs paid',
    required: false,
    words: [
      'emispaid',
      'paidemis',
      'noofemispaid',
      'emipaid',
      'installmentspaid',
      'paidinstallments'
    ]
  },
  {
    key: 'paidUpTo',
    label: 'Paid up to',
    required: false,
    words: ['paidupto', 'paiduptodate', 'lastpaiddate', 'lastpaymentdate']
  },
  {
    key: 'overdueAmount',
    label: 'Overdue amount',
    required: false,
    words: ['overdueamount', 'overdue', 'overdueamt', 'arrears', 'pendingamount', 'dueamount']
  },
  {
    key: 'agreementNo',
    label: 'Agreement number',
    required: false,
    words: [
      'agreementnumber',
      'agreementno',
      'agreement',
      'loanno',
      'loannumber',
      'accountno',
      'accountnumber',
      'agrno',
      'contractno'
    ]
  },
  {
    key: 'principal',
    label: 'Principal',
    required: false,
    words: ['principal', 'loanamount', 'financeamount', 'amountfinanced', 'principalamount']
  },
  {
    key: 'address',
    label: 'Address',
    required: false,
    words: ['address', 'customeraddress', 'addr']
  }
] as const

export type FieldKey = (typeof FIELDS)[number]['key']
/** Field -> column index in the sheet, or null when the sheet does not have it. */
export type Mapping = Partial<Record<FieldKey, number | null>>

/** Columns of the blank sheet (I12), in order. */
export const BLANK_SHEET_COLUMNS = [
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

const norm = (h: unknown): string =>
  String(h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Same headers give the same signature, so a remembered match can be found again. */
export function signature(headers: unknown[]): string {
  return headers.map(norm).join('|')
}

/** Best guess at the match. Exact words win over partial ones; each column is used once. */
export function autoMatch(headers: unknown[]): Mapping {
  const cols = headers.map(norm)
  const used = new Set<number>()
  const mapping: Mapping = {}
  for (const pass of ['exact', 'start'] as const) {
    for (const f of FIELDS) {
      if (mapping[f.key] !== undefined) continue
      for (const w of f.words) {
        const i = cols.findIndex(
          (c, idx) => !used.has(idx) && c !== '' && (pass === 'exact' ? c === w : c.startsWith(w))
        )
        if (i >= 0) {
          mapping[f.key] = i
          used.add(i)
          break
        }
      }
    }
  }
  return mapping
}

/** Sheets often have a title above the header row. Pick the row in the first 10 that matches the most fields. */
export function findHeaderRow(rows: unknown[][]): number {
  let best = 0
  let bestScore = -1
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const score = Object.keys(autoMatch(rows[r] ?? [])).length
    if (score > bestScore) {
      best = r
      bestScore = score
    }
  }
  return best
}

export function missingRequired(mapping: Mapping): string[] {
  return FIELDS.filter(
    (f) => f.required && (mapping[f.key] === undefined || mapping[f.key] === null)
  ).map((f) => f.label)
}
