import { describe, expect, it } from 'vitest'
import { maskMobile, normalizeMobile, showMobile } from '../../src/core/mobile'

describe('C6: mobile numbers', () => {
  it.each(['98765 43210', '+91-9876543210', '09876543210', '919876543210', 9876543210])(
    '%s saves as 919876543210',
    (input) => {
      expect(normalizeMobile(input)).toEqual({ ok: true, value: '919876543210' })
    }
  )

  it('refuses a 9-digit number with a clear message', () => {
    const r = normalizeMobile('987654321')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/10 digits/)
  })

  it('refuses a number starting with 1 to 5', () => {
    const r = normalizeMobile('5876543210')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/start with 6, 7, 8 or 9/)
  })

  it('shows and hides digits', () => {
    expect(showMobile('919876543210')).toBe('98765 43210')
    expect(maskMobile('919876543210')).toBe('98XXXXXX10')
  })
})
