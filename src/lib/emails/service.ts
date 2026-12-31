// Persistence for one-off emails. No schema of its own:
//   - the email itself is a composed_instances row with template_type "email:<id>"
//   - each send (queued or sent) is a dispatch_queue row with the same template_type
// Sent rows are history and are never rewritten here.

import { deliverOrFail } from "./deliver"
import { format, startOfWeek } from "date-fns"
import type { TemplateStyleSettings } from "@/lib/email/card-builder"
import type { VisualConfig } from "@/lib/email/visual-config-types"
import type { SmartSectionContext } from "@/lib/email/smart-section-builder"
import { buildEmailHtml, contentFromTemplate, type EmailContent } from "./content"
import { eventKey, fillEventDetails, type EventDetails } from "./event-details"
import { composeSubject, sendAtFor, type SendRecord } from "./schedule"

export const EMAIL_PREFIX = "email:"

// The Supabase client is passed in so these functions can be tested with a fake.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface EmailMeta {
  templateId: string | null
  visualConfig: VisualConfig | null
  style: TemplateStyleSettings
  eventDate: string | null
  /** Reminder label per queued send, so subjects can be rebuilt after an edit. */
  labels: Record<string, string>
  /** The calendar date this email was made for, if any. */
  event?: { key: string; typeId: string; vars: Record<string, string> }
}

export interface Email {
  id: string
  name: string
  subject: string
  content: EmailContent
  meta: EmailMeta
  mailingListId: string
  smtpConfigId: string
  additionalRecipients: string
  isActive: boolean
  isNew: boolean
  updatedAt: string | null
}

export interface EmailWithSends extends Email {
  sends: SendRecord[]
}

export type SmartContext = SmartSectionContext | null

export interface EmailTemplate {
  id: string
  name: string
  subject_template: string
  body_template: string
  style_settings: Record<string, unknown> | null
}

const UNNAMED = "Untitled email"

/**
 * What to call an email in lists. An empty `name` means it follows the heading,
 * then the subject, so it is never stuck with what it was first saved as.
 */
export function emailName(email: Pick<Email, "name" | "subject" | "content">): string {
  return email.name.trim() || email.content.title?.trim() || email.subject.trim() || UNNAMED
}

export function newEmail(template?: EmailTemplate | null): Email {
  let parsed: Record<string, unknown> = {}
  if (template) {
    try {
      parsed = JSON.parse(template.body_template)
    } catch {
      parsed = {}
    }
  }
  return {
    id: crypto.randomUUID(),
    name: template?.name ?? "",
    subject: template?.subject_template ?? "",
    content: contentFromTemplate(parsed, template?.name),
    meta: {
      templateId: template?.id ?? null,
      visualConfig: (parsed.visualConfig as VisualConfig) ?? null,
      style: (template?.style_settings ?? {}) as TemplateStyleSettings,
      eventDate: null,
      labels: {},
    },
    mailingListId: "",
    smtpConfigId: "",
    additionalRecipients: "",
    isActive: true,
    isNew: true,
    updatedAt: null,
  }
}

/**
 * Fill an email already being written from a template. The content and design
 * are replaced; recipients, event date and the email's name are kept.
 */
export function applyTemplate(email: Email, template: EmailTemplate): Email {
  const fresh = newEmail(template)
  const subject = fresh.subject || email.subject
  const filled = email.meta.event
    ? fillEventDetails(subject, fresh.content, email.meta.event.vars)
    : { subject, content: fresh.content }
  return {
    ...email,
    name: email.name || fresh.name,
    ...filled,
    meta: {
      ...email.meta,
      templateId: fresh.meta.templateId,
      visualConfig: fresh.meta.visualConfig,
      style: fresh.meta.style,
    },
  }
}

/**
 * A new email for one date of a calendar event. Recipients and sender are
 * carried over from the last email made for the same kind of event.
 */
export function newEventEmail(
  template: EmailTemplate | null | undefined,
  details: EventDetails,
  previous?: Email
): Email {
  const email = newEmail(template)
  const ownTitle = email.content.title && email.content.title !== template?.name
  const content = { ...email.content, title: ownTitle ? email.content.title : details.title }
  const filled = fillEventDetails(details.subject || email.subject || details.title, content, details.vars)
  return {
    ...email,
    ...filled,
    name: `${details.title} – ${details.vars.weekLabel}`,
    meta: {
      ...email.meta,
      eventDate: details.date,
      event: { key: eventKey(details.eventId, details.date), typeId: details.eventTypeId, vars: details.vars },
    },
    mailingListId: previous?.mailingListId ?? "",
    smtpConfigId: previous?.smtpConfigId ?? "",
    additionalRecipients: previous?.additionalRecipients ?? "",
  }
}

/** A fresh, unsent copy of an earlier email. */
export function duplicateEmail(source: Email): Email {
  return {
    ...source,
    id: crypto.randomUUID(),
    content: structuredClone(source.content),
    meta: { ...source.meta, eventDate: null, labels: {}, event: undefined },
    isActive: true,
    isNew: true,
    updatedAt: null,
  }
}

export function emailHtml(email: Email, ctx: SmartContext): string {
  return buildEmailHtml(email.content, email.meta.style, email.meta.visualConfig, ctx)
}

interface EmailRow {
  id: string
  name: string
  subject: string
  form_data: Record<string, unknown>
  mailing_list_id: string | null
  smtp_config_id: string | null
  additional_recipients: string | null
  is_active: boolean
  updated_at: string | null
}

function fromRow(row: EmailRow): Email {
  const { _email, ...content } = row.form_data ?? {}
  const meta = (_email ?? {}) as Partial<EmailMeta>
  // A stored name that only repeats the heading or subject was filled in for us
  const automatic = [UNNAMED, content.title, row.subject].includes(row.name)
  return {
    id: row.id,
    name: automatic ? "" : row.name,
    subject: row.subject,
    content: contentFromTemplate(content),
    meta: {
      templateId: meta.templateId ?? null,
      visualConfig: meta.visualConfig ?? null,
      style: meta.style ?? {},
      eventDate: meta.eventDate ?? null,
      labels: meta.labels ?? {},
      event: meta.event,
    },
    mailingListId: row.mailing_list_id ?? "",
    smtpConfigId: row.smtp_config_id ?? "",
    additionalRecipients: row.additional_recipients ?? "",
    isActive: row.is_active,
    isNew: false,
    updatedAt: row.updated_at,
  }
}

export async function listEmails(db: Db): Promise<EmailWithSends[]> {
  const [rows, sends] = await Promise.all([
    db
      .from("composed_instances")
      .select("id, name, subject, form_data, mailing_list_id, smtp_config_id, additional_recipients, is_active, updated_at")
      .like("template_type", `${EMAIL_PREFIX}%`)
      .order("updated_at", { ascending: false }),
    db
      .from("dispatch_queue")
      .select("id, status, subject, scheduled_at, sent_at, template_type")
      .like("template_type", `${EMAIL_PREFIX}%`)
      .neq("status", "cancelled")
      .order("scheduled_at", { ascending: true }),
  ])
  if (rows.error) throw new Error(rows.error.message)
  if (sends.error) throw new Error(sends.error.message)

  return (rows.data as EmailRow[]).map((row) => ({
    ...fromRow(row),
    sends: (sends.data as (SendRecord & { template_type: string })[]).filter(
      (s) => s.template_type === EMAIL_PREFIX + row.id
    ),
  }))
}

function recipientColumns(email: Email) {
  return {
    mailing_list_id: email.mailingListId || null,
    smtp_config_id: email.smtpConfigId || null,
    additional_recipients: email.additionalRecipients.trim() || null,
  }
}

async function writeEmail(db: Db, email: Email, userId: string | null) {
  const columns = {
    name: emailName(email),
    subject: email.subject.trim(),
    form_data: { ...email.content, _email: email.meta },
    is_active: email.isActive,
    recur_until: email.meta.eventDate,
    ...recipientColumns(email),
  }
  let result = email.isNew
    ? await db
        .from("composed_instances")
        .insert({
          ...columns,
          id: email.id,
          template_type: EMAIL_PREFIX + email.id,
          event_type_id: null,
          week_start: format(startOfWeek(new Date(), { weekStartsOn: 0 }), "yyyy-MM-dd"),
          is_recurring: false,
          created_by: userId,
        })
        .select("id")
    : await db.from("composed_instances").update(columns).eq("id", email.id).select("id")

  // An earlier attempt got as far as saving, then failed: carry on as an update.
  if (email.isNew && result.error?.code === "23505") {
    result = await db.from("composed_instances").update(columns).eq("id", email.id).select("id")
  }

  if (result.error) throw new Error(result.error.message)
  // Row-level security rejects silently: no error, no rows.
  if (!result.data?.length) throw new Error("Nothing was saved. You may not have permission.")
}

async function cancelSends(db: Db, ids: string[]) {
  if (ids.length === 0) return
  const { error } = await db
    .from("dispatch_queue")
    .update({ status: "cancelled" })
    .in("id", ids)
    .in("status", ["pending", "previewed", "approved"])
  if (error) throw new Error(error.message)
}

export interface SaveResult {
  email: Email
  updatedSends: number
  cancelledSends: number
}

/**
 * Save the email and bring its queued sends up to date, so a later edit is
 * what actually goes out. Sends dated after the event date are cancelled.
 */
export async function saveEmail(db: Db, email: Email, userId: string | null, ctx: SmartContext): Promise<SaveResult> {
  await writeEmail(db, email, userId)

  const waiting = await db
    .from("dispatch_queue")
    .select("id, scheduled_at")
    .eq("template_type", EMAIL_PREFIX + email.id)
    .in("status", ["pending", "previewed", "approved"])
  if (waiting.error) throw new Error(waiting.error.message)

  const rows = (waiting.data ?? []) as { id: string; scheduled_at: string | null }[]
  const { eventDate } = email.meta
  const tooLate = rows.filter(
    (r) => eventDate && r.scheduled_at && r.scheduled_at.slice(0, 10) > eventDate
  )
  await cancelSends(db, tooLate.map((r) => r.id))

  const keep = rows.filter((r) => !tooLate.includes(r))
  const html = emailHtml(email, ctx)
  for (const row of keep) {
    const { error } = await db
      .from("dispatch_queue")
      .update({
        subject: composeSubject(email.meta.labels[row.id], email.subject.trim()),
        body_html: html,
        ...recipientColumns(email),
      })
      .eq("id", row.id)
      .in("status", ["pending", "previewed", "approved"])
    if (error) throw new Error(error.message)
  }

  return {
    email: { ...email, isNew: false },
    updatedSends: keep.length,
    cancelledSends: tooLate.length,
  }
}

async function insertDispatch(
  db: Db,
  email: Email,
  userId: string | null,
  ctx: SmartContext,
  send: { label: string; scheduledAt: Date; status: "approved" | "pending" }
): Promise<string> {
  const { data, error } = await db
    .from("dispatch_queue")
    .insert({
      template_type: EMAIL_PREFIX + email.id,
      subject: composeSubject(send.label, email.subject.trim()),
      body_html: emailHtml(email, ctx),
      scheduled_at: send.scheduledAt.toISOString(),
      week_start: format(startOfWeek(send.scheduledAt, { weekStartsOn: 0 }), "yyyy-MM-dd"),
      status: send.status,
      created_by: userId,
      ...(send.status === "approved" ? { approved_by: userId } : {}),
      ...recipientColumns(email),
    })
    .select("id")
    .single()
  if (error || !data) throw new Error(error?.message ?? "Could not queue the email.")
  return data.id as string
}

/** Queue one send for the morning of `date`. Returns the updated email. */
export async function scheduleSend(
  db: Db,
  email: Email,
  userId: string | null,
  ctx: SmartContext,
  date: string,
  label: string
): Promise<Email> {
  const saved = (await saveEmail(db, email, userId, ctx)).email
  const id = await insertDispatch(db, saved, userId, ctx, {
    label,
    scheduledAt: sendAtFor(date),
    status: "approved",
  })
  const next: Email = { ...saved, meta: { ...saved.meta, labels: { ...saved.meta.labels, [id]: label } } }
  await writeEmail(db, next, userId)
  return next
}

/**
 * Save and send immediately. `deliver` asks the server to send one dispatch.
 * A failed delivery is recorded as failed instead of being left queued.
 */
export async function sendNow(
  db: Db,
  email: Email,
  userId: string | null,
  ctx: SmartContext,
  label: string,
  deliver: (dispatchId: string) => Promise<{ ok: boolean; error?: string }>
): Promise<Email> {
  const saved = (await saveEmail(db, email, userId, ctx)).email
  const id = await insertDispatch(db, saved, userId, ctx, {
    label,
    scheduledAt: new Date(),
    status: "pending",
  })
  const result = await deliverOrFail(db, id, deliver)
  if (!result.ok) throw new Error(result.error)
  return saved
}

export async function cancelSend(db: Db, dispatchId: string) {
  await cancelSends(db, [dispatchId])
}

/**
 * Remove an email from the list. One that was never sent is deleted; one with
 * history is only archived, so the record of what went out stays intact.
 */
export async function removeEmail(db: Db, email: EmailWithSends): Promise<"deleted" | "archived"> {
  await cancelSends(db, email.sends.map((s) => s.id))

  // Ask the database, so a send made in another tab is not overlooked.
  const history = await db
    .from("dispatch_queue")
    .select("id")
    .eq("template_type", EMAIL_PREFIX + email.id)
    .in("status", ["sent", "sending", "failed"])
  if (history.error) throw new Error(history.error.message)

  const archive = (history.data?.length ?? 0) > 0
  const result = archive
    ? await db.from("composed_instances").update({ is_active: false }).eq("id", email.id).select("id")
    : await db.from("composed_instances").delete().eq("id", email.id).select("id")
  if (result.error) throw new Error(result.error.message)
  if (!result.data?.length) throw new Error("Nothing was removed. You may not have permission.")
  return archive ? "archived" : "deleted"
}
