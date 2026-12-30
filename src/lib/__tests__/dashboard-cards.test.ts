import { describe, it, expect } from 'vitest'
import {
  buildEventForm,
  cardPreview,
  cardSummary,
  draftForCard,
  eventForWeek,
  pickHost,
  refreshFromDefaults,
  subjectVars,
} from '../dashboard/cards'
import type { BibleStudyFormData, WomensStudyFormData } from '@/components/dashboard/communication-edit-forms'

const friday = new Date(2027, 0, 1)
const design = { title: 'Bible Study', topic: 'Acts', time: '7:30 PM', hostNames: 'Template Host', address: '1 Template St', message: 'Join us' }
const sanRamon = { hostName: 'John & Mary', address: '1 San Ramon Way', city: 'San Ramon', phone: '111' }
const mountainHouse = { hostName: 'Paul & Lydia', address: '2 Mountain Rd', city: 'Mountain House', phone: '222' }

const build = (host: typeof sanRamon, extra: Partial<Parameters<typeof buildEventForm>[1]> = {}) =>
  buildEventForm('bible_study', {
    defaults: design, ownsTemplate: true, date: friday, offMessage: null, time: null, host, ...extra,
  }) as BibleStudyFormData

describe('two locations of the same kind', () => {
  it('each card shows only its own details', () => {
    const a = build(sanRamon)
    const b = build(mountainHouse, { ownsTemplate: false, time: '6:00 PM', draft: { topic: 'Romans' } })

    const htmlA = cardPreview('bible_study', a, undefined, 'Dec 27 – Jan 2', 'A')!
    const htmlB = cardPreview('bible_study', b, undefined, 'Dec 27 – Jan 2', 'B')!
    expect(htmlA).toContain('1 San Ramon Way')
    expect(htmlA).not.toContain('Mountain Rd')
    expect(htmlB).toContain('2 Mountain Rd')
    expect(htmlB).not.toContain('San Ramon Way')
    expect(subjectVars('bible_study', a, 'w').topic).toBe('Acts')
    expect(subjectVars('bible_study', b, 'w')).toMatchObject({ topic: 'Romans', time: '6:00 PM' })
    expect(cardSummary('bible_study', b).lines.join(' ')).toContain('Paul & Lydia')
  })

  it("never borrows the other location's host or links from the template", () => {
    const host = pickHost({ template: {} })
    expect(host).toMatchObject({ hostName: 'TBD', address: 'TBD' })

    const form = buildEventForm('womens_study', {
      defaults: { zoomLink: 'https://zoom/theirs', location: 'Their hall' },
      ownsTemplate: false, date: friday, offMessage: null, time: null, host, zoomLink: 'https://zoom/mine',
    }) as WomensStudyFormData
    expect(form.zoomLink).toBe('https://zoom/mine')
    expect(form.location).toBe('')

    const refreshed = refreshFromDefaults('bible_study', build(mountainHouse), design, false) as BibleStudyFormData
    expect(refreshed.address).toBe('2 Mountain Rd')
  })

  it('orders hosts: calendar date, signup, event default, template', () => {
    const template = { hostName: 'Template Host' }
    expect(pickHost({ instance: sanRamon, signup: mountainHouse, template }).hostName).toBe('John & Mary')
    expect(pickHost({ signup: mountainHouse, eventDefault: sanRamon, template }).hostName).toBe('Paul & Lydia')
    expect(pickHost({ eventDefault: sanRamon, template }).hostName).toBe('John & Mary')
    expect(pickHost({ template }).hostName).toBe('Template Host')
  })

  it('gives each card its own draft; an old draft with no event type goes to the first only', () => {
    const cards = [{ eventTypeId: 'sr', templateType: 'bible_study' }, { eventTypeId: 'mh', templateType: 'bible_study' }]
    const draft = (id: string | null) => ({ event_type_id: id, template_type: 'bible_study' })
    const legacy = { bible_study: draft(null) }
    expect(draftForCard(cards[1], cards, { sr: draft('sr') }, legacy)).toBeUndefined()
    expect(draftForCard(cards[0], cards, {}, legacy)).toBe(legacy.bible_study)
    expect(draftForCard(cards[1], cards, { mh: draft('mh') }, legacy)?.event_type_id).toBe('mh')
  })

  it("uses the event's own time over the shared template's", () => {
    expect(build(sanRamon, { eventTime: '6:00 PM' }).time).toBe('6:00 PM')
    expect(build(sanRamon, { eventTime: '6:00 PM', draft: { time: '6:15 PM' } }).time).toBe('6:15 PM')
    expect(build(sanRamon, { eventTime: '6:00 PM', time: '5:00 PM', draft: { time: '6:15 PM' } }).time).toBe('5:00 PM')
  })

  it("keeps this week's saved changes on every kind of gathering", () => {
    const draft = { message: 'Bring a friend', primaryColor: '#123456', footerVerse: 'Psalm 1', date: 'Saturday' }
    for (const kind of ['bible_study', 'womens_study', 'prayer_meeting'] as const) {
      const form = buildEventForm(kind, {
        defaults: design, ownsTemplate: true, draft, date: friday, offMessage: null, time: null, host: sanRamon,
      })
      expect(form).toMatchObject({ message: 'Bring a friend', primaryColor: '#123456', footerVerse: 'Psalm 1' })
    }
    const typed = buildEventForm('prayer_meeting', {
      defaults: design, ownsTemplate: true, draft, date: null, hasEvent: false, offMessage: null, time: null, host: sanRamon,
    })
    expect(typed).toMatchObject({ date: 'Saturday' })
  })

  it('picks the event that falls in the week', () => {
    const events = [
      { id: 'old', recurrence_rule: null, start_date: '2026-11-01' },
      { id: 'now', recurrence_rule: null, start_date: '2027-01-01' },
    ]
    expect(eventForWeek(events, new Date(2026, 11, 27), new Date(2027, 0, 2, 23, 59)).event?.id).toBe('now')
  })
})
