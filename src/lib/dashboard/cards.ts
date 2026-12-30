// The weekly cards on This Week.
//
// A card belongs to one event type (one location). Its `kind` (bible_study,
// prayer_meeting, ...) only chooses the design and the edit form: every function
// here works on the form it is given and keeps no data of its own, so two event
// types of the same kind never see each other's details.

import { format } from "date-fns"
import {
  buildAnniversaryCard,
  buildBibleStudyCard,
  buildBirthdayCard,
  buildBulletinCard,
  buildPrayerMeetingCard,
  buildShoeboxMinistryCard,
  buildStyleContext,
  buildWomensStudyCard,
  extractCommonCardData,
  type BaseCardData,
  type TemplateStyleSettings,
} from "@/lib/email/card-builder"
import { interp, makeAnniversaryVars, makeBirthdayVars, makeBulletinVars, makeEventVars } from "@/lib/interpolate"
import { getOccurrences } from "@/lib/recurrence"
import { extractCommonFields, type CommonCardFields } from "@/lib/template-defaults"
import type {
  AnniversaryFormData,
  BaseFormData,
  BibleStudyFormData,
  BirthdayFormData,
  BulletinFormData,
  PrayerMeetingFormData,
  ShoeboxMinistryFormData,
  WomensStudyFormData,
} from "@/components/dashboard/communication-edit-forms"

export type CardForm =
  | BirthdayFormData
  | AnniversaryFormData
  | BibleStudyFormData
  | WomensStudyFormData
  | PrayerMeetingFormData
  | BulletinFormData
  | ShoeboxMinistryFormData

/** Kinds that describe one gathering with a date and time. */
export const EVENT_KINDS = ["bible_study", "womens_study", "prayer_meeting"] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export function cardKind(templateType: string): string {
  return templateType === "mountain_house_bible_study" ? "bible_study" : templateType
}

export function isEventKind(kind: string): kind is EventKind {
  return (EVENT_KINDS as readonly string[]).includes(kind)
}

const NO_DATE: Record<EventKind, string> = {
  bible_study: "No bible study this week",
  womens_study: "No study this week",
  prayer_meeting: "Not scheduled this week",
}

export const noDateText = (kind: EventKind) => NO_DATE[kind]

// ── Finding a card's own event and draft ─────────────────────────────────────

interface Schedulable {
  recurrence_rule: string | null
  start_date?: string | null
}

/** The first of a card's own events that falls in the week, else its first event. */
export function eventForWeek<E extends Schedulable>(events: E[], weekStart: Date, weekEnd: Date): { event: E | undefined; date: Date | null } {
  for (const event of events) {
    const occurrence = getOccurrences(event.recurrence_rule, weekStart, weekEnd)[0]
    if (occurrence) return { event, date: occurrence }
    if (!event.recurrence_rule && event.start_date) {
      const start = new Date(`${event.start_date}T00:00:00`)
      if (start >= weekStart && start <= weekEnd) return { event, date: start }
    }
  }
  return { event: events[0], date: null }
}

/**
 * The saved draft for a card: the one for its event type. Old drafts that name
 * no event type go to the first card of their kind, never to a second one.
 */
export function draftForCard<D extends { event_type_id: string | null; template_type: string }>(
  card: { eventTypeId: string; templateType: string },
  cards: { eventTypeId: string; templateType: string }[],
  byEventType: Record<string, D>,
  legacyByType: Record<string, D>
): D | undefined {
  if (byEventType[card.eventTypeId]) return byEventType[card.eventTypeId]
  const first = cards.find((c) => c.templateType === card.templateType)
  return first?.eventTypeId === card.eventTypeId ? legacyByType[card.templateType] : undefined
}

// ── Filling an event card ────────────────────────────────────────────────────

export interface HostDetails {
  hostName: string
  address: string
  city: string
  phone: string
}

/** Calendar date override, then the signup, then the event's default host, then the template. */
export function pickHost(sources: {
  instance?: HostDetails | null
  signup?: HostDetails | null
  eventDefault?: HostDetails | null
  template: Partial<HostDetails>
}): HostDetails {
  const { instance, signup, eventDefault, template } = sources
  return (
    instance ??
    signup ??
    eventDefault ?? {
      hostName: template.hostName ?? "TBD",
      address: template.address ?? "TBD",
      city: template.city ?? "",
      phone: template.phone ?? "",
    }
  )
}

export interface EventCardInput {
  /** Template design for this kind. */
  defaults: Record<string, unknown>
  /**
   * False when the template was saved for another event type of the same kind:
   * its host, place and links then describe somewhere else and are not used.
   */
  ownsTemplate: boolean
  draft?: Record<string, unknown>
  /** The date this week, or null when there is none. */
  date: Date | null
  /** False when the card has no event on the Calendar at all. */
  hasEvent?: boolean
  /** Set when cancelled or on a break; shown instead of the date. */
  offMessage: string | null
  /** Time set on the Calendar for this date, already formatted. */
  time: string | null
  /** The event's usual time, already formatted. */
  eventTime?: string | null
  host: HostDetails
  locationOverride?: string | null
  zoomLink?: string | null
}

export function buildEventForm(kind: EventKind, input: EventCardInput): CardForm {
  const { defaults, ownsTemplate, date, offMessage, host, locationOverride } = input
  const draft = input.draft ?? {}
  // Message, header and colours: the design with this week's changes over it
  const common = extractCommonFields({ ...defaults, ...draft } as unknown as CommonCardFields)
  const text = (value: unknown, fallback = "") => (value as string | undefined) ?? fallback
  /** A detail that belongs to one place: the draft, else the template only if it is this card's. */
  const own = (key: string, fallback = "") => text(draft[key], ownsTemplate ? text(defaults[key], fallback) : fallback)
  const dateText = offMessage ?? (date ? format(date, "EEEE, MMMM do") : NO_DATE[kind])
  // This date's Calendar time, then this week's change, the event's usual time, the template
  const time = (fallback: string) => input.time ?? text(draft.time, input.eventTime ?? text(defaults.time, fallback))
  const hosted = offMessage
    ? { hostNames: "", address: "", city: "", phone: "" }
    : { hostNames: host.hostName, address: host.address, city: host.city, phone: host.phone }

  if (kind === "bible_study") {
    if (common.resourceLinks.length === 0 && defaults.resourceLinkUrl) {
      common.resourceLinks = [{ label: text(defaults.resourceLinkLabel) || "View Resources", url: text(defaults.resourceLinkUrl) }]
    }
    return {
      ...common,
      title: text(draft.title, text(defaults.title, "Bible Study This Friday")),
      date: dateText,
      time: time("7:30 PM"),
      topic: text(draft.topic, text(defaults.topic)),
      ...hosted,
      ...(draft.useSubjectAsTitle !== undefined ? { useSubjectAsTitle: draft.useSubjectAsTitle } : {}),
    } as BibleStudyFormData
  }

  if (kind === "womens_study") {
    return {
      ...common,
      title: text(draft.title, text(defaults.title, "Women's Bible Study")),
      topic: text(draft.topic, text(defaults.topic)),
      date: dateText,
      time: time("7:00 PM"),
      zoomLink: own("zoomLink", input.zoomLink ?? ""),
      zoomMeetingId: own("zoomMeetingId"),
      zoomPasscode: own("zoomPasscode"),
      location: locationOverride || own("location"),
      ...(draft.useSubjectAsTitle !== undefined ? { useSubjectAsTitle: draft.useSubjectAsTitle } : {}),
    } as WomensStudyFormData
  }

  return {
    ...common,
    // With no calendar event, a date typed for this week still counts
    date: !offMessage && !date && input.hasEvent === false ? text(draft.date, text(defaults.date, "")) : dateText,
    time: time("6:00 PM"),
    ...hosted,
    dinnerNote: own("dinnerNote"),
    signupLink: own("signupLink"),
  } as PrayerMeetingFormData
}

/** Template design without the fields that come from the Calendar. */
export function refreshFromDefaults(kind: string, form: CardForm, defaults: Record<string, unknown>, ownsTemplate: boolean): CardForm {
  if (!isEventKind(kind)) return { ...form, ...extractCommonFields(defaults as unknown as CommonCardFields) } as CardForm
  const skip = new Set(["date", "time", "hostNames", "address", "city", "phone"])
  if (!ownsTemplate) ["zoomLink", "zoomMeetingId", "zoomPasscode", "location", "signupLink", "dinnerNote"].forEach((k) => skip.add(k))
  return { ...form, ...Object.fromEntries(Object.entries(defaults).filter(([k]) => !skip.has(k))) } as CardForm
}

// ── Subject, preview and summaries ───────────────────────────────────────────

/** Break messages are not dates, so they never go into a subject. */
const subjectDate = (date: string) => (date.includes("🏖️") || date.includes("On break") || date.includes("No ") ? "This Week" : date)

export function subjectVars(templateType: string, form: CardForm, weekLabel: string): Record<string, string> {
  switch (cardKind(templateType)) {
    case "birthday":
      return makeBirthdayVars(weekLabel, (form as BirthdayFormData).birthdays.map((b) => b.name))
    case "anniversary":
      return makeAnniversaryVars(weekLabel, (form as AnniversaryFormData).anniversaries.map((a) => `${a.husbandName} & ${a.wifeName}`))
    case "bible_study":
    case "womens_study": {
      const f = form as BibleStudyFormData
      return makeEventVars(weekLabel, subjectDate(f.date), f.time, f.topic || "")
    }
    case "prayer_meeting": {
      const f = form as PrayerMeetingFormData
      return makeEventVars(weekLabel, subjectDate(f.date || ""), f.time, "")
    }
    case "bulletin":
      return makeBulletinVars(weekLabel, weekLabel)
    case "shoebox_ministry":
      return { weekLabel, date: (form as ShoeboxMinistryFormData).dueDate }
    default:
      return { weekLabel }
  }
}

/** Used when the template has no subject of its own. */
export function fallbackSubject(templateType: string, form: CardForm, weekLabel: string): string {
  switch (cardKind(templateType)) {
    case "birthday": return `Happy Birthday! — Week of ${weekLabel}`
    case "anniversary": return `Happy Anniversary! — Week of ${weekLabel}`
    case "bible_study": return `Bible Study This Friday — ${subjectDate((form as BibleStudyFormData).date)}`
    case "womens_study": return `Women's Bible Study This Wednesday`
    case "prayer_meeting": return `Monthly Prayer Meeting — ${subjectDate((form as PrayerMeetingFormData).date || "Date TBD")}`
    case "bulletin": return `Weekly Bulletin for ${(form as BulletinFormData).weekLabel}`
    case "shoebox_ministry": return `Operation Christmas Child — Shoebox Ministry`
    default: return `Communication — Week of ${weekLabel}`
  }
}

function filledCommon(form: BaseFormData, vars: Record<string, string>): BaseCardData {
  return {
    ...extractCommonCardData(form),
    message: interp(form.message, vars) || undefined,
    headerSubtitle: interp(form.headerSubtitle, vars) || undefined,
    footerVerse: interp(form.footerVerse, vars) || undefined,
  }
}

export function cardPreview(
  templateType: string,
  form: CardForm,
  style: TemplateStyleSettings | undefined,
  weekLabel: string,
  subject: string
): string | null {
  const context = buildStyleContext(style)
  switch (cardKind(templateType)) {
    case "birthday": {
      const f = form as BirthdayFormData
      if (f.birthdays.length === 0) return null
      const vars = makeBirthdayVars(f.weekLabel, f.birthdays.map((b) => b.name))
      return buildBirthdayCard({ weekLabel: f.weekLabel, birthdays: f.birthdays, ...filledCommon(f, vars) }, context)
    }
    case "anniversary": {
      const f = form as AnniversaryFormData
      if (f.anniversaries.length === 0) return null
      const vars = makeAnniversaryVars(f.weekLabel, f.anniversaries.map((a) => `${a.husbandName} & ${a.wifeName}`))
      return buildAnniversaryCard({ weekLabel: f.weekLabel, anniversaries: f.anniversaries, ...filledCommon(f, vars) }, context)
    }
    case "bible_study": {
      const f = form as BibleStudyFormData
      const vars = makeEventVars(weekLabel, f.date, f.time, f.topic || "")
      return buildBibleStudyCard({
        title: f.useSubjectAsTitle ? subject : interp(f.title, vars),
        date: f.date,
        time: f.time,
        topic: interp(f.topic, vars),
        hostNames: f.hostNames || undefined,
        address: f.address || undefined,
        city: f.city || undefined,
        phone: f.phone || undefined,
        ...filledCommon(f, vars),
      }, context)
    }
    case "womens_study": {
      const f = form as WomensStudyFormData
      const vars = makeEventVars(weekLabel, f.date, f.time, f.topic || "")
      return buildWomensStudyCard({
        title: f.useSubjectAsTitle ? subject : interp(f.title, vars),
        topic: interp(f.topic, vars),
        date: f.date,
        time: f.time,
        zoomLink: f.zoomLink || undefined,
        zoomMeetingId: f.zoomMeetingId || undefined,
        zoomPasscode: f.zoomPasscode || undefined,
        location: f.location || undefined,
        ...filledCommon(f, vars),
      }, context)
    }
    case "prayer_meeting": {
      const f = form as PrayerMeetingFormData
      return buildPrayerMeetingCard({
        hostNames: f.hostNames,
        address: f.address,
        city: f.city || undefined,
        phone: f.phone || undefined,
        date: f.date || "TBD",
        time: f.time,
        dinnerNote: f.dinnerNote || undefined,
        signupLink: f.signupLink || undefined,
        ...filledCommon(f, {}),
      }, context)
    }
    case "bulletin": {
      const f = form as BulletinFormData
      return buildBulletinCard({
        weekLabel: f.weekLabel,
        birthdays: f.birthdays,
        anniversaries: f.anniversaries,
        helpers: f.helpers,
        events: f.events,
        upcomingEvents: f.upcomingEvents,
        sectionOrder: f.sectionOrder,
        ...filledCommon(f, makeBulletinVars(weekLabel, weekLabel)),
      }, context)
    }
    case "shoebox_ministry": {
      const f = form as ShoeboxMinistryFormData
      return buildShoeboxMinistryCard({ dueDate: f.dueDate, onlineLink: f.onlineLink, pdfPath: f.pdfPath, ...extractCommonCardData(f) }, context)
    }
    default:
      return null
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const listed = (names: string[], max: number) =>
  names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} +${names.length - max} more`

export interface CardSummary {
  hasContent: boolean
  /** One line on the small card. */
  short: string
  /** Lines in the opened card. */
  lines: string[]
  links: { label: string; url: string }[]
}

export function cardSummary(templateType: string, form: CardForm): CardSummary {
  const links = (form.resourceLinks ?? []).filter((l) => l.url)
  switch (cardKind(templateType)) {
    case "birthday": {
      const names = (form as BirthdayFormData).birthdays.map((b) => b.name).filter(Boolean)
      return {
        hasContent: names.length > 0,
        short: names.length ? plural(names.length, "birthday") : "None this week",
        lines: [names.length ? `${plural(names.length, "birthday")}: ${listed(names, 3)}` : "No birthdays this week"],
        links,
      }
    }
    case "anniversary": {
      const names = (form as AnniversaryFormData).anniversaries.map((a) => `${a.husbandName} & ${a.wifeName}`)
      const count = plural(names.length, "anniversary", "anniversaries")
      return {
        hasContent: names.length > 0,
        short: names.length ? count : "None this week",
        lines: [names.length ? `${count}: ${listed(names, 2)}` : "No anniversaries this week"],
        links,
      }
    }
    case "bible_study": {
      const f = form as BibleStudyFormData
      const on = f.date !== NO_DATE.bible_study
      const lines = [f.date.toLowerCase().includes("no ") ? f.date : `${f.date} at ${f.time}`]
      if (f.hostNames && f.hostNames !== "TBD") lines.push(`Host: ${f.hostNames}${f.address !== "TBD" ? ` — ${f.address}` : ""}`)
      if (f.topic) lines.push(`Topic: ${f.topic}`)
      return { hasContent: on, short: on ? `${f.date} at ${f.time}` : "No study this week", lines, links }
    }
    case "womens_study": {
      const f = form as WomensStudyFormData
      const on = f.date !== NO_DATE.womens_study
      return {
        hasContent: on,
        short: on ? `${f.date} at ${f.time}` : "No study this week",
        lines: [`${f.date} at ${f.time} via Zoom`, ...(f.topic ? [`Topic: ${f.topic}`] : [])],
        links: [...(f.zoomLink ? [{ label: "Join Zoom Meeting", url: f.zoomLink }] : []), ...links],
      }
    }
    case "prayer_meeting": {
      const f = form as PrayerMeetingFormData
      const lines = [f.date ? `${f.date} at ${f.time}` : "Date not set — click Edit to configure"]
      if (f.hostNames && f.hostNames !== "TBD") lines.push(`Host: ${f.hostNames}`)
      if (f.dinnerNote) lines.push(f.dinnerNote)
      return {
        hasContent: !!f.date && f.date !== NO_DATE.prayer_meeting,
        short: f.date ? `${f.date} at ${f.time}` : "Not scheduled",
        lines,
        links: [...(f.signupLink ? [{ label: "Sign Up", url: f.signupLink }] : []), ...links],
      }
    }
    case "bulletin": {
      const f = form as BulletinFormData
      const parts = [
        f.birthdays.length && plural(f.birthdays.length, "birthday"),
        f.anniversaries.length && plural(f.anniversaries.length, "anniversary", "anniversaries"),
        f.helpers.length && plural(f.helpers.length, "helper"),
        f.events.length && plural(f.events.length, "event"),
      ].filter(Boolean)
      return {
        hasContent: true,
        short: `${f.birthdays.length + f.anniversaries.length + f.events.length} items`,
        lines: [parts.length ? `Contains: ${parts.join(", ")}` : "Empty bulletin — add content"],
        links,
      }
    }
    case "shoebox_ministry": {
      const f = form as ShoeboxMinistryFormData
      return {
        hasContent: !!f.dueDate,
        short: f.dueDate || "No due date set",
        lines: [`Due: ${f.dueDate}`, f.onlineLink ? "Online builder link included" : ""].filter(Boolean),
        links: [...(f.onlineLink ? [{ label: "Build a Shoebox Online", url: f.onlineLink }] : []), ...links],
      }
    }
    default:
      return { hasContent: false, short: "", lines: [], links }
  }
}
