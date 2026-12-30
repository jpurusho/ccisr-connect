import { startOfMonth, endOfMonth, format } from "date-fns"
import { getOccurrences } from "@/lib/recurrence"

export interface HostAssignment {
  date: string
  familyId: string
  familyName: string
  responseId: string
  memberName: string
}

export interface AssignmentPreview {
  date: string
  familyId: string | null
  familyName: string | null
  responseId: string | null
  memberName: string | null
  existing: boolean
  cancelled?: boolean
}

export function computeOccurrencesForMonth(
  recurrenceRule: string,
  year: number,
  month: number
): Date[] {
  const start = startOfMonth(new Date(year, month - 1, 1))
  const end = endOfMonth(start)
  return getOccurrences(recurrenceRule, start, end)
}

export function buildRotationPreview(
  occurrences: Date[],
  responses: { responseId: string; familyId: string; familyName: string; memberName: string }[],
  existingInstances: { date: string; hostFamilyId: string | null; responseId: string | null; status?: string | null }[],
  today: string = format(new Date(), "yyyy-MM-dd")
): AssignmentPreview[] {
  const existingMap = new Map(existingInstances.map((i) => [i.date, i]))
  let responseIdx = 0

  return occurrences.map((occ) => {
    const date = format(occ, "yyyy-MM-dd")
    const existing = existingMap.get(date)
    const empty = { date, familyId: null, familyName: null, responseId: null, memberName: null, existing: false }

    if (existing?.status === "cancelled") return { ...empty, cancelled: true }

    // A host already on the calendar wins, whether it came from a signup or was typed in
    if (existing?.hostFamilyId) {
      return { ...empty, familyId: existing.hostFamilyId, responseId: existing.responseId, existing: true }
    }

    if (date < today || responses.length === 0) return empty

    const resp = responses[responseIdx++ % responses.length]
    return {
      date,
      familyId: resp.familyId,
      familyName: resp.familyName,
      responseId: resp.responseId,
      memberName: resp.memberName,
      existing: false,
    }
  })
}
