export type MobileResult = { ok: true; value: string } | { ok: false; error: string }

/** Stores mobiles as '91' + 10 digits starting with 6 to 9. Accepts spaces, dashes, +91 and a leading 0. */
export function normalizeMobile(input: string | number): MobileResult {
  let digits = String(input).replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length !== 10) {
    return { ok: false, error: `Mobile number must have 10 digits (this one has ${digits.length})` }
  }
  if (!/^[6-9]/.test(digits)) {
    return { ok: false, error: 'Mobile number must start with 6, 7, 8 or 9' }
  }
  return { ok: true, value: `91${digits}` }
}

/** '919876543210' -> '98765 43210' for showing on screen. */
export function showMobile(stored: string): string {
  const d = stored.slice(-10)
  return `${d.slice(0, 5)} ${d.slice(5)}`
}

/** Hides the middle digits for logs: '919876543210' -> '98XXXXXX10'. */
export function maskMobile(stored: string): string {
  const d = stored.slice(-10)
  return `${d.slice(0, 2)}XXXXXX${d.slice(-2)}`
}
