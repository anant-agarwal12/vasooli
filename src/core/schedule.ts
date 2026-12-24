import { daysBetween, monthDate, monthsBetween, parseDate, parts } from './dates'

export type ScheduleInput = {
  startDate: string
  endDate?: string | null
  tenureMonths?: number | null
  /** Day of month from the sheet's or form's due date column. */
  dueDay?: number | null
}

export type Schedule =
  | {
      needsCheck: false
      dueDay: number
      tenureMonths: number
      endDate: string
      firstDueDate: string
      dueDates: string[]
    }
  | {
      needsCheck: true
      reason: string
      dueDay: number
      tenureMonths: number | null
      endDate: string | null
    }

/** "10", "10 Jan 2027" and "10 Mar 2027" all mean the 10th (S1). */
export function dueDayFrom(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  const s = String(input).trim()
  if (!s) return null
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s)
    return n >= 1 && n <= 31 ? n : null
  }
  const date = parseDate(s)
  return date ? parts(date).d : null
}

/**
 * Works out the EMI dates (S1 to S4). Every due date is counted from the first one and the
 * due day, never from the previous due date, so 31 Jan gives 28 Feb then 31 Mar.
 */
export function buildSchedule(input: ScheduleInput): Schedule {
  const start = parts(input.startDate)
  const dueDay = input.dueDay ?? start.d
  const end = input.endDate ?? null
  let tenure = input.tenureMonths ?? null
  const check = (reason: string): Schedule => ({
    needsCheck: true,
    reason,
    dueDay,
    tenureMonths: tenure,
    endDate: end
  })

  if (!end && !tenure) return check('Enter the tenure or the end date')
  if (end && end <= input.startDate) return check('End date is not after the start date')

  // How many months after the start month the first EMI falls: 1 normally, 0 if due in the starting month.
  let offset = 1
  if (end) {
    const months = monthsBetween(input.startDate, end)
    if (!tenure) {
      tenure = months
    } else {
      const expectedEnd = monthDate(start.y, start.m, tenure, start.d)
      if (Math.abs(daysBetween(expectedEnd, end)) <= 1 || months === tenure) offset = 1
      else if (months === tenure - 1) offset = 0
      else return check(`End date does not fit a tenure of ${tenure} months`)
    }
  }
  if (!tenure || tenure < 1 || tenure > 600) return check('Tenure must be between 1 and 600 months')

  const dueDates: string[] = []
  for (let k = 0; k < tenure; k++) dueDates.push(monthDate(start.y, start.m, offset + k, dueDay))
  if (dueDates[0] < input.startDate) return check('The first EMI would fall before the start date')

  return {
    needsCheck: false,
    dueDay,
    tenureMonths: tenure,
    endDate: end ?? dueDates[dueDates.length - 1],
    firstDueDate: dueDates[0],
    dueDates
  }
}

/** How many EMIs fell due before `today`. Used to suggest "EMIs already paid" for old agreements. */
export function countDueBefore(dueDates: string[], today: string): number {
  return dueDates.filter((d) => d < today).length
}
