export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** Whether a month (1-12) of a signup's year is over. Without a year it means this year. */
export function isPastMonth(month: number, year?: number | null, now: Date = new Date()): boolean {
  const y = year || now.getFullYear()
  return y < now.getFullYear() || (y === now.getFullYear() && month < now.getMonth() + 1)
}

/** Whether a signup answer (month number, month name or "yyyy-mm-dd") falls in the given month. */
export function matchesMonth(value: string | number, month: number, year: number): boolean {
  if (typeof value === "number") return value === month
  const iso = /^(\d{4})-(\d{2})/.exec(value)
  if (iso) return Number(iso[1]) === year && Number(iso[2]) === month
  return MONTH_NAMES[month - 1]?.toLowerCase() === value.toLowerCase()
}
