// Pure date and status rules for one-off emails. All dates are yyyy-MM-dd.

/**
 * The scheduled-send job runs once a day at 14:55 UTC (see vercel.json), so a
 * send date maps to 14:00 UTC that day: early morning in California.
 */
export const SEND_HOUR_UTC = 14

export function sendAtFor(date: string): Date {
  return new Date(`${date}T${String(SEND_HOUR_UTC).padStart(2, "0")}:00:00Z`)
}

export function composeSubject(label: string | null | undefined, subject: string): string {
  // "Reminder:" and "Reminder" both give "Reminder: subject"
  const prefix = label?.trim().replace(/[\s:]+$/, "")
  return prefix ? `${prefix}: ${subject}` : subject
}

/** An email is over once its event date has passed. The day itself still counts. */
export function isPastEvent(eventDate: string | null | undefined, today: string): boolean {
  return !!eventDate && eventDate < today
}

/** Why a send date cannot be used, or null when it is fine. */
export function scheduleError(date: string, eventDate: string | null, now: Date): string | null {
  if (!date) return "Choose a date."
  if (eventDate && date > eventDate) return "That is after the event date."
  if (sendAtFor(date) <= now) return "That morning's send has already gone. Use Send now, or pick a later date."
  return null
}

export interface SendRecord {
  id: string
  status: string
  subject: string
  scheduled_at: string | null
  sent_at: string | null
}

const WAITING = new Set(["pending", "previewed", "approved"])

export function isWaiting(send: { status: string }): boolean {
  return WAITING.has(send.status)
}

/**
 * True when a scheduled send should have gone out by now: the daily job has run
 * (14:55 UTC, up to an hour late) and the row is still waiting.
 */
export function isOverdue(scheduledAt: string | null | undefined, now: Date = new Date()): boolean {
  return !!scheduledAt && now.getTime() - new Date(scheduledAt).getTime() > 2 * 60 * 60 * 1000
}

export type EmailState = "draft" | "scheduled" | "sent" | "past" | "archived"

export function emailState(
  email: { isActive: boolean; eventDate: string | null },
  sends: { status: string }[],
  today: string
): EmailState {
  if (!email.isActive) return "archived"
  if (isPastEvent(email.eventDate, today)) return "past"
  if (sends.some(isWaiting)) return "scheduled"
  if (sends.some((s) => s.status === "sent")) return "sent"
  return "draft"
}

/** The calendar day a dispatch belongs on: when it went out, or when it will. */
export function dispatchCalendarDate(d: {
  status: string
  sent_at: string | null
  scheduled_at: string | null
  week_start: string | null
  created_at: string
}): Date {
  if (d.status === "sent" && d.sent_at) return new Date(d.sent_at)
  if (d.scheduled_at) return new Date(d.scheduled_at)
  if (d.week_start) return new Date(`${d.week_start}T00:00:00`)
  return new Date(d.created_at)
}
