import { addDays, format, startOfWeek } from "date-fns"

/** The `week_start` (Sunday) of the week the dashboard is showing. */
export function weekStartFor(weekOffset: number, now: Date = new Date()): string {
  return format(startOfWeek(addDays(now, weekOffset * 7), { weekStartsOn: 0 }), "yyyy-MM-dd")
}

/** The year in which a month/day of the shown week falls (a week can span New Year). */
export function yearInWeek(weekStart: Date, month: number, day: number): number {
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i)
    if (d.getMonth() + 1 === month && d.getDate() === day) return d.getFullYear()
  }
  return weekStart.getFullYear()
}
