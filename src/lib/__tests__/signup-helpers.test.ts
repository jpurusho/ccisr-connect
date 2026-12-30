import { describe, it, expect } from 'vitest'
import { isPastMonth, matchesMonth } from '../signup/months'
import { buildRotationPreview } from '../signup/assign-hosts'
import { redactAuditChanges } from '../signup/redact'

describe('signup months', () => {
  const now = new Date(2026, 11, 30)

  it('treats next year as upcoming', () => {
    expect(isPastMonth(1, 2027, now)).toBe(false)
    expect(isPastMonth(1, undefined, now)).toBe(true)
    expect(isPastMonth(12, 2026, now)).toBe(false)
  })

  it('matches numbers, names and dates', () => {
    expect(matchesMonth(1, 1, 2027)).toBe(true)
    expect(matchesMonth('january', 1, 2027)).toBe(true)
    expect(matchesMonth('2027-01-05', 1, 2027)).toBe(true)
    expect(matchesMonth('2026-01-05', 1, 2027)).toBe(false)
  })
})

describe('buildRotationPreview', () => {
  const resp = { responseId: 'r1', familyId: 'f1', familyName: 'A', memberName: 'A' }
  const days = [1, 8, 15, 22].map((d) => new Date(2027, 0, d))

  it('keeps manual hosts and skips past and cancelled dates', () => {
    const preview = buildRotationPreview(days, [resp], [
      { date: '2027-01-08', hostFamilyId: 'manual', responseId: null },
      { date: '2027-01-15', hostFamilyId: null, responseId: null, status: 'cancelled' },
    ], '2027-01-05')

    expect(preview.map((p) => [p.familyId, p.existing])).toEqual([
      [null, false], ['manual', true], [null, false], ['f1', false],
    ])
    expect(preview[2].cancelled).toBe(true)
  })
})

describe('redactAuditChanges', () => {
  const changes = { ipHash: 'x', responseData: { name: 'A', p1: '555', _memberPhone: '1' }, memberId: 'm' }

  it('hides phones and network data from anonymous visitors', () => {
    expect(redactAuditChanges(changes, ['p1'], false)).toEqual({ responseData: { name: 'A' }, memberId: 'm' })
  })

  it('keeps phones for signed-in users', () => {
    expect(redactAuditChanges(changes, ['p1'], true)).toEqual({ responseData: changes.responseData, memberId: 'm' })
  })
})
