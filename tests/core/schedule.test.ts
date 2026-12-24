import { describe, expect, it } from 'vitest'
import { buildSchedule, countDueBefore, dueDayFrom } from '../../src/core/schedule'
import { emiStatus } from '../../src/core/status'
import { formatDate, indiaDate, indiaMinutes, parseDate } from '../../src/core/dates'
import { formatRupees, rupeesToPaise } from '../../src/core/money'

describe('first EMI table (REQUIREMENTS section 6)', () => {
  const rows: [string, string | null, number, number | null, string | null, string | null][] = [
    ['2027-01-05', '2028-01-05', 12, null, '2027-02-05', '2028-01-05'],
    ['2027-01-05', '2027-12-05', 12, null, '2027-01-05', '2027-12-05'],
    ['2027-01-01', '2027-12-31', 12, null, '2027-02-01', '2028-01-01'],
    ['2027-01-05', null, 12, 10, '2027-02-10', '2028-01-10'],
    ['2027-01-05', '2028-06-05', 12, null, null, null]
  ]
  it.each(rows)('start %s end %s tenure %i due %s', (start, end, tenure, due, first, last) => {
    const s = buildSchedule({ startDate: start, endDate: end, tenureMonths: tenure, dueDay: due })
    if (first === null) {
      expect(s.needsCheck).toBe(true)
      return
    }
    expect(s.needsCheck).toBe(false)
    if (s.needsCheck) return
    expect(s.firstDueDate).toBe(first)
    expect(s.dueDates.at(-1)).toBe(last)
    expect(s.dueDates).toHaveLength(12)
  })

  it('12 EMIs of Rs 5,000 total Rs 60,000', () => {
    const s = buildSchedule({ startDate: '2027-01-05', tenureMonths: 12 })
    if (s.needsCheck) throw new Error('unexpected')
    expect(s.dueDates.length * rupeesToPaise('5,000')!).toBe(rupeesToPaise(60000))
  })
})

describe('S1: due date given as a day or a date', () => {
  it.each(['10', '10 Jan 2027', '10 Mar 2027', '10/03/2027', '2027-03-10'])(
    '%s means the 10th',
    (v) => {
      expect(dueDayFrom(v)).toBe(10)
    }
  )
  it('blank or nonsense gives no day', () => {
    expect(dueDayFrom('')).toBeNull()
    expect(dueDayFrom('32')).toBeNull()
    expect(dueDayFrom('soon')).toBeNull()
  })
})

describe('S3: month ends never drift', () => {
  it('31 Jan 2027 gives 28 Feb, 31 Mar, 30 Apr', () => {
    const s = buildSchedule({ startDate: '2026-12-31', tenureMonths: 4, dueDay: 31 })
    if (s.needsCheck) throw new Error('unexpected')
    expect(s.dueDates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('start 31 Jan 2027 with no due date', () => {
    const s = buildSchedule({ startDate: '2027-01-31', tenureMonths: 3 })
    if (s.needsCheck) throw new Error('unexpected')
    expect(s.dueDates).toEqual(['2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('31 Jan 2028 gives 29 Feb in a leap year', () => {
    const s = buildSchedule({ startDate: '2028-01-31', tenureMonths: 2 })
    if (s.needsCheck) throw new Error('unexpected')
    expect(s.dueDates).toEqual(['2028-02-29', '2028-03-31'])
  })
})

describe('S4: missing tenure or end date', () => {
  it('works out the tenure from the dates', () => {
    const s = buildSchedule({ startDate: '2027-01-05', endDate: '2028-01-05' })
    expect(s.needsCheck).toBe(false)
    if (!s.needsCheck) expect(s.tenureMonths).toBe(12)
  })
  it('works out the end date from the tenure', () => {
    const s = buildSchedule({ startDate: '2027-01-05', tenureMonths: 12 })
    if (!s.needsCheck) expect(s.endDate).toBe('2028-01-05')
  })
  it('needs checking with neither', () => {
    expect(buildSchedule({ startDate: '2027-01-05' }).needsCheck).toBe(true)
  })
  it('needs checking when the first EMI falls before the start', () => {
    const s = buildSchedule({
      startDate: '2027-01-15',
      endDate: '2027-12-15',
      tenureMonths: 12,
      dueDay: 10
    })
    expect(s.needsCheck).toBe(true)
  })
  it('needs checking when the end date is before the start', () => {
    expect(buildSchedule({ startDate: '2027-01-05', endDate: '2026-01-05' }).needsCheck).toBe(true)
  })
})

describe('S5: EMI status', () => {
  it('comes from the date and the tick', () => {
    expect(emiStatus('2027-02-05', null, '2027-02-01')).toBe('upcoming')
    expect(emiStatus('2027-02-05', null, '2027-02-05')).toBe('due_today')
    expect(emiStatus('2027-02-05', null, '2027-02-06')).toBe('overdue')
    expect(emiStatus('2027-02-05', 'staff', '2027-02-06')).toBe('received')
    expect(emiStatus('2027-02-05', 'import', '2027-02-06')).toBe('received')
    expect(emiStatus('2027-02-05', 'assumed', '2027-02-06')).toBe('assumed')
  })
  it('counts EMIs due before today', () => {
    expect(countDueBefore(['2027-01-05', '2027-02-05', '2027-03-05'], '2027-02-05')).toBe(1)
  })
})

describe('dates and money helpers', () => {
  it('reads common date formats, day first', () => {
    expect(parseDate('05/01/2027')).toBe('2027-01-05')
    expect(parseDate('5-1-27')).toBe('2027-01-05')
    expect(parseDate('5 Jan 2027')).toBe('2027-01-05')
    expect(parseDate('05-Jan-2027')).toBe('2027-01-05')
    expect(parseDate('Jan 5, 2027')).toBe('2027-01-05')
    expect(parseDate('2027-01-05')).toBe('2027-01-05')
    expect(parseDate('31/02/2027')).toBeNull()
    expect(parseDate('hello')).toBeNull()
  })
  it('formats dates for messages', () => {
    expect(formatDate('2027-02-05')).toBe('5 Feb 2027')
  })
  it('works in India time whatever the PC clock zone', () => {
    const now = new Date('2027-02-04T20:00:00Z') // 1:30 am on 5 Feb in India
    expect(indiaDate(now)).toBe('2027-02-05')
    expect(indiaMinutes(now)).toBe(90)
  })
  it('keeps money in whole paise', () => {
    expect(rupeesToPaise('5,000')).toBe(500000)
    expect(rupeesToPaise('₹ 5,000.5')).toBe(500050)
    expect(rupeesToPaise('Rs. 1,00,000')).toBe(10000000)
    expect(rupeesToPaise('5000.123')).toBeNull()
    expect(rupeesToPaise('-5')).toBeNull()
    expect(formatRupees(10000000)).toBe('1,00,000')
    expect(formatRupees(500050)).toBe('5,000.50')
  })
})
