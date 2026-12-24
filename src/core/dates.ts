// Dates are 'YYYY-MM-DD' strings in India time. Nothing here reads the clock.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const IST_OFFSET_MS = 330 * 60 * 1000

export function ymd(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parts(date: string): { y: number; m: number; d: number } {
  return { y: +date.slice(0, 4), m: +date.slice(5, 7), d: +date.slice(8, 10) }
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const { y, m, d } = parts(s)
  return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}

/** The date `k` months after year/month, on `day` (or the month's last day if shorter). Never drifts. */
export function monthDate(y: number, m: number, k: number, day: number): string {
  const total = y * 12 + (m - 1) + k
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return ymd(ny, nm, Math.min(day, daysInMonth(ny, nm)))
}

function utc(date: string): number {
  const { y, m, d } = parts(date)
  return Date.UTC(y, m - 1, d)
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86400000)
}

export function addDays(date: string, n: number): string {
  const t = new Date(utc(date) + n * 86400000)
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/** Calendar months from a to b, ignoring the day: Jan 2027 to Dec 2027 is 11. */
export function monthsBetween(a: string, b: string): number {
  const pa = parts(a)
  const pb = parts(b)
  return (pb.y - pa.y) * 12 + (pb.m - pa.m)
}

/** India date for a moment in time. Callers pass the moment in; this never reads the clock. */
export function indiaDate(now: Date): string {
  const t = new Date(now.getTime() + IST_OFFSET_MS)
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/** Minutes since midnight, India time. 10:30 am is 630. */
export function indiaMinutes(now: Date): number {
  const t = new Date(now.getTime() + IST_OFFSET_MS)
  return t.getUTCHours() * 60 + t.getUTCMinutes()
}

/** '5 Feb 2027' */
export function formatDate(date: string): string {
  const { y, m, d } = parts(date)
  const name = MONTHS[m - 1]
  return `${d} ${name[0].toUpperCase()}${name.slice(1)} ${y}`
}

/** Excel stores dates as days since 30 Dec 1899. */
export function fromExcelSerial(n: number): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 200000) return null
  const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000)
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/**
 * Reads the date formats office staff type or Excel exports:
 * 2027-01-05, 05/01/2027, 5-1-27, 5.1.2027 (day first), 5 Jan 2027, 5-Jan-2027, Jan 5 2027.
 */
export function parseDate(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ')
  if (!s) return null
  let y: number, m: number, d: number
  let r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ t].*)?$/.exec(s)
  if (r) {
    ;[y, m, d] = [+r[1], +r[2], +r[3]]
  } else if ((r = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})(?: .*)?$/.exec(s))) {
    ;[d, m, y] = [+r[1], +r[2], +r[3]]
  } else if ((r = /^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*\.?[-/. ]?(\d{2}|\d{4})$/.exec(s))) {
    ;[d, m, y] = [+r[1], MONTHS.indexOf(r[2]) + 1, +r[3]]
  } else if ((r = /^([a-z]{3})[a-z]*\.?[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(s))) {
    ;[m, d, y] = [MONTHS.indexOf(r[1]) + 1, +r[2], +r[3]]
  } else {
    return null
  }
  if (y < 100) y += 2000
  if (m < 1) return null
  const out = ymd(y, m, d)
  return isValidDate(out) ? out : null
}
