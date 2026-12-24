import { countDueBefore } from './schedule'

export type SheetPaid = {
  emisPaid: number | null
  paidUpTo: string | null
  overduePaise: number | null
}

export type PaidResult =
  | { kind: 'sheet'; count: number; how: string }
  | { kind: 'assumed'; count: number }
  | { kind: 'check'; reason: string }

/**
 * How many EMIs are paid, from the sheet (I4). Tries the number of EMIs paid, then the
 * paid-up-to date, then the overdue amount. With none, EMIs due before today are assumed paid (I5).
 */
export function paidFromSheet(
  p: SheetPaid,
  dueDates: string[],
  emiPaise: number,
  today: string
): PaidResult {
  const dueBefore = countDueBefore(dueDates, today)
  if (p.emisPaid !== null) {
    if (p.emisPaid > dueDates.length) {
      return {
        kind: 'check',
        reason: `Sheet says ${p.emisPaid} EMIs paid, but there are only ${dueDates.length}`
      }
    }
    return { kind: 'sheet', count: p.emisPaid, how: 'EMIs paid' }
  }
  if (p.paidUpTo !== null) {
    return {
      kind: 'sheet',
      count: dueDates.filter((d) => d <= p.paidUpTo!).length,
      how: 'Paid up to'
    }
  }
  if (p.overduePaise !== null) {
    if (p.overduePaise % emiPaise !== 0) {
      return { kind: 'check', reason: 'Overdue amount is not a whole number of EMIs' }
    }
    const behind = p.overduePaise / emiPaise
    if (behind > dueBefore) {
      return {
        kind: 'check',
        reason: `Overdue amount is more than the ${dueBefore} EMIs due so far`
      }
    }
    return { kind: 'sheet', count: dueBefore - behind, how: 'Overdue amount' }
  }
  return { kind: 'assumed', count: dueBefore }
}
