// Money is whole paise everywhere. Rupees appear only on screen and in messages.

/** '5,000', '5000.50', 'Rs. 5,000/-', 'INR 5000' or 5000 -> paise. Null for anything else. */
export function rupeesToPaise(input: string | number): number | null {
  const s =
    typeof input === 'number'
      ? String(input)
      : input
          .replace(/[,\s₹]/g, '')
          .replace(/^(rs\.?|inr)/i, '')
          .replace(/\/-$/, '')
  const r = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s)
  if (!r) return null
  const paise = Number(r[1]) * 100 + Number((r[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(paise) ? paise : null
}

/** 500000 -> '5,000'; 500050 -> '5,000.50'. Indian grouping. */
export function formatRupees(paise: number): string {
  const whole = Math.trunc(paise / 100)
  const rest = Math.abs(paise % 100)
  const text = whole.toLocaleString('en-IN')
  return rest ? `${text}.${String(rest).padStart(2, '0')}` : text
}
