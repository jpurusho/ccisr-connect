import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns"
import { parseRecurrenceRule } from "@/lib/recurrence"

/**
 * Message for a write that failed. A write blocked by row-level security returns
 * no error and no rows, so callers must chain `.select("id")`.
 */
export function writeError(res: { error: { message: string } | null; data: unknown[] | null }): string | null {
  if (res.error) return res.error.message
  return res.data?.length ? null : "Nothing was changed. You may not have permission."
}

/** The visible day a birthday or anniversary falls on (a view may span two years). */
export function findDayByMonthDay(days: Date[], month: number, day: number): Date | undefined {
  return days.find((d) => d.getMonth() === month - 1 && d.getDate() === day)
}

/** Every date from start to end inclusive, as yyyy-MM-dd. */
export function datesBetween(start: string, end?: string | null): string[] {
  const first = parseISO(start)
  const count = end ? Math.max(0, differenceInCalendarDays(parseISO(end), first)) : 0
  return Array.from({ length: count + 1 }, (_, i) => format(addDays(first, i), "yyyy-MM-dd"))
}

/**
 * Moves for a one-time event's saved dates when its start date changes.
 * Ordered so a multi-day event never moves a row onto one not yet moved.
 */
export function planDateShift(
  rows: { id: string; instance_date: string }[],
  oldStart: string,
  oldEnd: string | null,
  newStart: string
): { id: string; instance_date: string }[] {
  const delta = differenceInCalendarDays(parseISO(newStart), parseISO(oldStart))
  if (delta === 0) return []
  const inOld = new Set(datesBetween(oldStart, oldEnd))
  return rows
    .filter((r) => inOld.has(r.instance_date))
    .sort((a, b) => (delta > 0 ? -1 : 1) * a.instance_date.localeCompare(b.instance_date))
    .map((r) => ({ id: r.id, instance_date: format(addDays(parseISO(r.instance_date), delta), "yyyy-MM-dd") }))
}

/**
 * Whether a saved date should no longer show: skipped or past the series end,
 * or (today onwards) left outside a one-time event's dates.
 */
export function isStaleInstance(
  event: { recurrence_rule: string | null; start_date?: string | null; end_date?: string | null },
  date: string,
  today: string
): boolean {
  if (event.recurrence_rule) {
    const { except, until } = parseRecurrenceRule(event.recurrence_rule)
    return except.includes(date) || (!!until && date > until)
  }
  if (!event.start_date || date < today) return false
  return date < event.start_date || date > (event.end_date || event.start_date)
}

/**
 * One event type per template tab. Several types can share a comm type (Bible
 * Study in two places), so the Templates page must load, find and save the same
 * one: the type with the newest default template, otherwise the first listed.
 */
export function canonicalTypeByTab(
  types: { id: string; tab: string }[],
  templates: { event_type_id: string; updated_at?: string | null }[]
): Record<string, string> {
  const updated = new Map<string, string>()
  for (const t of templates) {
    const at = t.updated_at ?? ""
    if (at >= (updated.get(t.event_type_id) ?? "")) updated.set(t.event_type_id, at)
  }
  const result: Record<string, string> = {}
  for (const { id, tab } of types) {
    const current = result[tab]
    const at = updated.get(id)
    if (!current || (at !== undefined && at > (updated.get(current) ?? ""))) result[tab] = id
  }
  return result
}
