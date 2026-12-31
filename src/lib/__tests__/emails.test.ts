import { createEmailHref, fillEventDetails, loadEventDetails } from '../emails/event-details'
import { describe, expect, it } from "vitest"
import { fakeDb } from "@/test/fake-db"
import { buildEmailHtml, contentFromTemplate } from "@/lib/emails/content"
import { composeSubject, dispatchCalendarDate, emailState, scheduleError, sendAtFor, isOverdue } from "@/lib/emails/schedule"
import {
  cancelSend,
  duplicateEmail,
  listEmails,
  newEmail,
  removeEmail,
  saveEmail,
  scheduleSend,
  sendNow,
  type Email,
  applyTemplate, newEventEmail, duplicateEmail as duplicateForEvent,
  emailName,
} from "@/lib/emails/service"

const template = {
  id: "t1",
  name: "New Year Service",
  subject_template: "New Year Service",
  body_template: JSON.stringify({
    title: "New Year Service",
    bodyHtml: "<p>Join us</p>",
    bannerImageUrl: "https://example.test/banner.jpg",
    headerTitleColor: "#123456",
    flyerSections: [{ imageUrl: "https://example.test/flyer.jpg", caption: "", resourceLinks: [] }],
  }),
  style_settings: null,
}

function draft(patch: Partial<Email> = {}): Email {
  return { ...newEmail(template), smtpConfigId: "smtp", mailingListId: "list", ...patch }
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const delivered = async () => ({ ok: true })

describe("email content", () => {
  it("carries banner, rich body, text colors and flyers over from a template", () => {
    const content = contentFromTemplate(JSON.parse(template.body_template))
    const html = buildEmailHtml(content)
    expect(html).toContain("<p>Join us</p>")
    expect(html).toContain("banner.jpg")
    expect(html).toContain("flyer.jpg")
    expect(html).toContain("#123456")
  })
})

describe("schedule rules", () => {
  it("adds a reminder label to the subject", () => {
    expect(composeSubject(" Reminder ", "Service")).toBe("Reminder: Service")
    expect(composeSubject("", "Service")).toBe("Service")
  })

  it("rejects dates after the event or already gone", () => {
    const now = new Date("2026-12-29T20:00:00Z")
    expect(scheduleError("2027-01-02", "2027-01-01", now)).toMatch(/after the event/)
    expect(scheduleError("2026-12-29", "2027-01-01", now)).toMatch(/already gone/)
    expect(scheduleError("2027-01-01", "2027-01-01", now)).toBeNull()
  })

  it("schedules ahead of the daily 14:55 UTC job", () => {
    expect(sendAtFor("2027-01-01").toISOString()).toBe("2027-01-01T14:00:00.000Z")
  })

  it("retires an email after its event date but not on it", () => {
    const sends = [{ status: "approved" }]
    expect(emailState({ isActive: true, eventDate: "2027-01-01" }, sends, "2027-01-01")).toBe("scheduled")
    expect(emailState({ isActive: true, eventDate: "2027-01-01" }, sends, "2027-01-02")).toBe("past")
  })

  it("puts a sent email on the day it went out and a queued one on its due day", () => {
    const base = { week_start: "2026-12-27", created_at: "2026-12-01T00:00:00Z", scheduled_at: "2026-12-31T14:00:00Z" }
    expect(dispatchCalendarDate({ ...base, status: "sent", sent_at: "2026-12-30T18:00:00Z" }).toISOString()).toContain("2026-12-30")
    expect(dispatchCalendarDate({ ...base, status: "approved", sent_at: null }).toISOString()).toContain("2026-12-31")
  })
})

describe("email service", () => {
  it("saves and reads back exactly what was written", async () => {
    const db = fakeDb()
    const email = draft()
    email.content.body = "Edited"
    email.meta.eventDate = inDays(10)
    await saveEmail(db, email, "u1", null)
    const [loaded] = await listEmails(db)
    expect(loaded.content).toEqual(email.content)
    expect(loaded.meta.eventDate).toBe(email.meta.eventDate)
    expect(loaded.mailingListId).toBe("list")
    expect(db.tables.composed_instances).toHaveLength(1)
  })

  it("updates queued reminders when the email is edited, keeping their labels", async () => {
    const db = fakeDb()
    let email = await scheduleSend(db, draft(), "u1", null, inDays(3), "Reminder")
    email = { ...email, subject: "Changed", content: { ...email.content, bodyHtml: "<p>New words</p>" } }
    const result = await saveEmail(db, email, "u1", null)
    expect(result.updatedSends).toBe(1)
    expect(db.tables.dispatch_queue[0]).toMatchObject({ subject: "Reminder: Changed", status: "approved" })
    expect(db.tables.dispatch_queue[0].body_html).toContain("New words")
    expect(db.tables.composed_instances).toHaveLength(1)
  })

  it("never rewrites a sent email", async () => {
    const db = fakeDb()
    let email = await sendNow(db, draft(), "u1", null, "", delivered)
    db.tables.dispatch_queue[0].status = "sent"
    const before = { ...db.tables.dispatch_queue[0] }
    email = { ...email, subject: "Something else" }
    await saveEmail(db, email, "u1", null)
    await cancelSend(db, before.id)
    expect(db.tables.dispatch_queue[0]).toEqual(before)
  })

  it("cancels reminders that fall after a moved-up event date", async () => {
    const db = fakeDb()
    const email = await scheduleSend(db, draft(), "u1", null, inDays(9), "")
    const result = await saveEmail(db, { ...email, meta: { ...email.meta, eventDate: inDays(5) } }, "u1", null)
    expect(result.cancelledSends).toBe(1)
    expect(db.tables.dispatch_queue[0].status).toBe("cancelled")
  })

  it("records a failed delivery and can be retried", async () => {
    const db = fakeDb()
    const email = draft()
    await expect(sendNow(db, email, "u1", null, "", async () => ({ ok: false, error: "No recipients" }))).rejects.toThrow("No recipients")
    expect(db.tables.dispatch_queue[0].status).toBe("failed")
    // Same unsaved object again: must not fail on a duplicate key.
    await sendNow(db, email, "u1", null, "", delivered)
    expect(db.tables.composed_instances).toHaveLength(1)
  })

  it("reports a save the database silently refused", async () => {
    const db = fakeDb({ composed_instances: [{ id: "x" }] }, { readOnly: true })
    await expect(saveEmail(db, draft({ id: "x", isNew: false }), "u1", null)).rejects.toThrow(/permission/)
  })

  it("deletes an unsent email but only archives one with history", async () => {
    const db = fakeDb()
    await scheduleSend(db, draft(), "u1", null, inDays(2), "")
    let [email] = await listEmails(db)
    expect(await removeEmail(db, email)).toBe("deleted")

    await sendNow(db, draft(), "u1", null, "", delivered)
    db.tables.dispatch_queue.at(-1)!.status = "sent" // the server does this on delivery
    ;[email] = await listEmails(db)
    expect(await removeEmail(db, email)).toBe("archived")
    expect(db.tables.composed_instances[0].is_active).toBe(false)
  })

  it("copies an email without its date or send history", async () => {
    const source = draft({ isNew: false })
    source.meta.eventDate = "2027-01-01"
    source.meta.labels = { d1: "Reminder" }
    const copy = duplicateEmail(source)
    expect(copy.id).not.toBe(source.id)
    expect(copy.meta).toMatchObject({ eventDate: null, labels: {} })
    expect(copy.content).toEqual(source.content)
  })
})

describe('applyTemplate', () => {
  it('replaces the content and keeps who and when', () => {
    const draft = { ...newEmail(), name: 'New Year', mailingListId: 'list-1' }
    draft.meta.eventDate = '2027-01-01'

    const result = applyTemplate(draft, {
      id: 't1',
      name: 'Invitation',
      subject_template: 'You are invited',
      body_template: JSON.stringify({ body: 'Join us', footerVerse: 'Psalm 100' }),
      style_settings: null,
    })

    expect(result).toMatchObject({ id: draft.id, name: 'New Year', subject: 'You are invited', mailingListId: 'list-1' })
    expect(result.content).toMatchObject({ body: 'Join us', footerVerse: 'Psalm 100' })
    expect(result.meta).toMatchObject({ templateId: 't1', eventDate: '2027-01-01' })
  })
})

describe('weekly emails from the calendar', () => {
  const template = {
    id: 't1',
    name: 'Youth template',
    subject_template: 'Youth Night {{date}}',
    body_template: JSON.stringify({ body: 'Come along' }),
    style_settings: null,
  }
  const seed = {
    events: [{ id: 'e1', event_type_id: 'et1', title: 'Youth Night', default_time: '19:00:00', host_family_id: 'f1', host_until: null }],
    event_types: [{ id: 'et1', default_template_id: 't1' }],
    families: [{ id: 'f1', family_name: 'Doe' }],
    addresses: [{ family_id: 'f1', full_address: '1 Main St', is_current: true }],
    members: [],
    event_instances: [] as Record<string, unknown>[],
  }

  it('fills in that date and keeps last time’s recipients', async () => {
    const details = await loadEventDetails(fakeDb(seed), 'e1', '2027-01-08')
    const previous = { ...newEmail(), mailingListId: 'list-1', smtpConfigId: 'smtp-1' }
    const email = newEventEmail(template, details!, previous)

    expect(email).toMatchObject({
      name: 'Youth Night – January 8',
      subject: 'Youth Night Friday, January 8',
      mailingListId: 'list-1',
      smtpConfigId: 'smtp-1',
    })
    expect(email.meta).toMatchObject({ eventDate: '2027-01-08', event: { key: 'e1:2027-01-08', typeId: 'et1' } })
    expect(email.content.title).toBe('Youth Night')
    // The subject places the date itself, so no extra box
    expect(email.content.customSections).toEqual([])
    expect(duplicateForEvent(email).meta.event).toBeUndefined()
  })

  it('uses the override for that date', async () => {
    const db = fakeDb({
      ...seed,
      event_instances: [{ event_id: 'e1', instance_date: '2027-01-08', location_override: 'Church hall', instance_subject: 'Games night', host_family_id: null }],
    })
    const details = await loadEventDetails(db, 'e1', '2027-01-08')
    expect(details).toMatchObject({ subject: 'Games night', vars: { location: 'Church hall', host: 'Doe' } })
  })

  it('adds a details box when the template has no placeholders, also after switching template', async () => {
    const details = await loadEventDetails(fakeDb(seed), 'e1', '2027-01-08')
    const email = newEventEmail({ ...template, subject_template: 'Youth Night' }, details!)
    const switched = applyTemplate(email, { ...template, id: 't2', subject_template: '' })

    for (const result of [email, switched]) {
      expect(result.content.customSections?.[0].entries).toEqual(
        expect.arrayContaining([{ label: 'Where', name: '1 Main St' }, { label: 'Host', name: 'Doe' }])
      )
    }
  })

  it('writes TBD where a template asks for something not yet set', () => {
    const content = { ...newEmail().content, body: 'Host: {{host}}' }
    expect(fillEventDetails('', content, { host: '' }).content.body).toBe('Host: TBD')
  })

  it('links to one date of one event', () => {
    expect(createEmailHref({ eventId: 'e1', date: '2027-01-08' })).toBe('/emails?eventId=e1&date=2027-01-08')
  })
})

describe('scheduled send safeguards', () => {
  it('never doubles the colon after a subject label', () => {
    expect(composeSubject('Reminder:', 'New Year Service')).toBe('Reminder: New Year Service')
    expect(composeSubject('Reminder : ', 'New Year Service')).toBe('Reminder: New Year Service')
    expect(composeSubject(':', 'New Year Service')).toBe('New Year Service')
  })

  it('calls a send overdue only after the daily job has had its chance', () => {
    const due = '2026-12-31T14:00:00Z'
    expect(isOverdue(due, new Date('2026-12-31T15:30:00Z'))).toBe(false)
    expect(isOverdue(due, new Date('2026-12-31T16:30:00Z'))).toBe(true)
    expect(isOverdue(null, new Date())).toBe(false)
  })
})

describe('email names', () => {
  it('follows the heading, then the subject, unless a name was given', () => {
    const email = newEmail()
    email.subject = 'Test Scheduled Email'
    email.content.title = ''
    expect(emailName(email)).toBe('Test Scheduled Email')
    email.content.title = 'Test Email'
    expect(emailName(email)).toBe('Test Email')
    expect(emailName({ ...email, name: 'New Year Service – January 1' })).toBe('New Year Service – January 1')
  })
})
