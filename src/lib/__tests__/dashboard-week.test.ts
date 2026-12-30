import { describe, it, expect, vi } from 'vitest'
import { weekStartFor, yearInWeek } from '../dashboard/week'
import { matchesMonth } from '../signup/auto-fill'
import { deliverOrFail } from '../emails/deliver'

describe('dashboard week across New Year', () => {
  const dec30 = new Date(2026, 11, 30)

  it('keeps the week that starts in the old year', () => {
    expect(weekStartFor(0, dec30)).toBe('2026-12-27')
    expect(weekStartFor(1, dec30)).toBe('2027-01-03')
  })

  it('gives a January day of that week the new year', () => {
    const weekStart = new Date(2026, 11, 27)
    expect(yearInWeek(weekStart, 1, 1)).toBe(2027)
    expect(yearInWeek(weekStart, 12, 28)).toBe(2026)
  })
})

describe('signup month matching', () => {
  it('uses the form year when there is one', () => {
    expect(matchesMonth('January', 2027, 1, 2026, '2025-12-01')).toBe(false)
    expect(matchesMonth('January', 2027, 1, 2027, '2026-12-01')).toBe(true)
  })

  it('otherwise takes the next such month after signing up', () => {
    expect(matchesMonth('January', 2027, 1, null, '2026-12-15T12:00:00Z')).toBe(true)
    expect(matchesMonth('January', 2027, 1, null, '2026-01-15T12:00:00Z')).toBe(false)
  })

  it('reads date values', () => {
    expect(matchesMonth('2027-01-05', 2027, 1, null, '2026-12-01')).toBe(true)
  })
})

describe('deliverOrFail', () => {
  it('marks a refused send as failed, only while still unclaimed', async () => {
    const eq = vi.fn()
    eq.mockReturnValue({ eq })
    const update = vi.fn(() => ({ eq }))

    const result = await deliverOrFail({ from: () => ({ update }) }, 'd1', async () => ({ ok: false, error: 'Too many requests' }))

    expect(result).toEqual({ ok: false, error: 'Too many requests' })
    expect(update).toHaveBeenCalledWith({ status: 'failed', error_message: 'Too many requests' })
    expect(eq).toHaveBeenCalledWith('status', 'pending')
  })
})
