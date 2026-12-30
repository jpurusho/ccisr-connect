// Turns one calendar date of an event into an email: looks up that date's time,
// place and host, and writes them into the template. Also links the email to the
// date, so the same one is reopened instead of created twice.

import { format } from "date-fns"
import { formatTimeRange } from "@/lib/date-utils"
import { interpolate, type TemplateVars } from "@/lib/interpolate"
import { batchResolveHostFamilies } from "@/lib/queries/batch-host-families"
import { resolveSignupAutoFill, type SignupFieldMap } from "@/lib/signup/auto-fill"
import type { EmailContent } from "./content"
import { composeSubject } from "./schedule"

/** event_types.comm_type for "my own template is the weekly email". */
export const CUSTOM_WEEKLY = "custom"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export function eventKey(eventId: string, date: string): string {
  return `${eventId}:${date}`
}

export function createEmailHref(event: { eventId: string; date: string }): string {
  return `/emails?${new URLSearchParams({ eventId: event.eventId, date: event.date })}`
}

export interface EventDetails {
  eventId: string
  eventTypeId: string
  templateId: string | null
  date: string
  title: string
  /** Set in Calendar for this date, if at all. */
  subject: string
  vars: TemplateVars
}

// Values can come from public signup forms and end up in HTML.
const clean = (value: string | null | undefined) => (value ?? "").replace(/[<>]/g, "").trim()
const known = (value: string | undefined) => (value && value !== "TBD" ? value : "")

export async function loadEventDetails(db: Db, eventId: string, date: string): Promise<EventDetails | null> {
  const [eventRes, instanceRes] = await Promise.all([
    db.from("events").select("*").eq("id", eventId).single(),
    db.from("event_instances").select("*").eq("event_id", eventId).eq("instance_date", date),
  ])
  const event = eventRes.data
  if (!event) return null
  const instance = instanceRes.data?.[0]

  const { data: type } = await db
    .from("event_types")
    .select("default_template_id, linked_signup_form_id, signup_field_map")
    .eq("id", event.event_type_id)
    .single()

  // Host and place: this date's override, then the signup, then the event's default.
  const day = new Date(`${date}T00:00:00`)
  const signup = type?.linked_signup_form_id && type?.signup_field_map
    ? await resolveSignupAutoFill(type.linked_signup_form_id, type.signup_field_map as SignupFieldMap, day)
    : null
  const defaultHost = !event.host_until || event.host_until >= date ? event.host_family_id : null
  const familyId: string | null = instance?.host_family_id ?? (signup?.hostName ? null : defaultHost) ?? null
  const family = familyId ? (await batchResolveHostFamilies([familyId], db)).get(familyId) : undefined

  const host = known(family?.hostName) || (instance?.host_family_id ? "" : signup?.hostName ?? "")
  const address = known(family?.address) || (instance?.host_family_id ? "" : signup?.address ?? "")

  return {
    eventId,
    eventTypeId: event.event_type_id,
    templateId: type?.default_template_id ?? null,
    date,
    title: event.title,
    subject: instance?.instance_subject
      ? composeSubject(instance.instance_subject_prefix, instance.instance_subject)
      : "",
    vars: {
      title: clean(event.title),
      date: format(day, "EEEE, MMMM d"),
      weekLabel: format(day, "MMMM d"),
      time: clean(formatTimeRange(instance?.instance_time ?? event.default_time, instance?.instance_end_time ?? event.default_end_time ?? null)),
      location: clean(instance?.location_override || address),
      host: clean(host),
      topic: clean(event.topic),
      online: clean(event.zoom_link),
    },
  }
}

const TEXT_FIELDS = ["title", "subtitle", "body", "bodyHtml", "message", "footerVerse", "headerTitle", "headerSubtitle"] as const
const DETAIL_TOKENS = /\{\{(date|time|location|host)\}\}/

/**
 * Write the event's details into the email. A template that places them itself
 * (with {{date}}, {{time}}, {{location}} or {{host}}) is left to do so;
 * otherwise a "Details" box is added.
 */
export function fillEventDetails(
  subject: string,
  content: EmailContent,
  vars: TemplateVars
): { subject: string; content: EmailContent } {
  const placed = [subject, ...TEXT_FIELDS.map((f) => content[f] ?? "")].some((text) => DETAIL_TOKENS.test(text))
  // A detail nobody has set yet reads "TBD" where the template asks for it.
  const shown = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v || "TBD"]))

  const filled: EmailContent = { ...content }
  for (const field of TEXT_FIELDS) {
    const text = content[field]
    if (text) filled[field] = interpolate(text, shown)
  }

  const entries = [
    { label: "When", name: [vars.date, vars.time].filter(Boolean).join(", ") },
    { label: "Where", name: vars.location },
    { label: "Host", name: vars.host },
    { label: "Online", name: vars.online },
  ].filter((e) => e.name)
  if (!placed && entries.length > 0) {
    filled.customSections = [{ title: "Details", emoji: "📅", entries }, ...(content.customSections ?? [])]
  }

  return { subject: interpolate(subject, shown), content: filled }
}
