import { describe, it, expect } from "vitest"
import { eachDayOfInterval } from "date-fns"
import { canonicalTypeByTab, datesBetween, findDayByMonthDay, isStaleInstance, planDateShift, writeError } from "../calendar-utils"

describe("calendar utils", () => {
  it("treats a write that changed nothing as a failure", () => {
    expect(writeError({ error: null, data: [{ id: "a" }] })).toBeNull()
    expect(writeError({ error: null, data: [] })).toMatch(/permission/)
    expect(writeError({ error: { message: "boom" }, data: null })).toBe("boom")
  })

  it("finds a birthday across New Year", () => {
    const days = eachDayOfInterval({ start: new Date(2026, 11, 27), end: new Date(2027, 0, 2) })
    expect(findDayByMonthDay(days, 1, 2)).toEqual(new Date(2027, 0, 2))
    expect(findDayByMonthDay(days, 3, 1)).toBeUndefined()
  })

  it("moves a one-time event's saved dates without collisions", () => {
    const rows = [{ id: "a", instance_date: "2027-01-10" }, { id: "b", instance_date: "2027-01-11" }]
    expect(datesBetween("2027-01-10", "2027-01-11")).toEqual(["2027-01-10", "2027-01-11"])
    expect(planDateShift(rows, "2027-01-10", "2027-01-11", "2027-01-11")).toEqual([
      { id: "b", instance_date: "2027-01-12" },
      { id: "a", instance_date: "2027-01-11" },
    ])
    expect(planDateShift(rows, "2027-01-10", "2027-01-11", "2027-01-10")).toEqual([])
  })

  it("hides skipped dates and leftovers of a moved one-time event, but keeps past ones", () => {
    const series = { recurrence_rule: "FREQ=WEEKLY;BYDAY=FR;EXCEPT=2027-01-08" }
    expect(isStaleInstance(series, "2027-01-08", "2027-01-01")).toBe(true)
    expect(isStaleInstance(series, "2027-01-14", "2027-01-01")).toBe(false)
    const once = { recurrence_rule: null, start_date: "2027-01-17", end_date: null }
    expect(isStaleInstance(once, "2027-01-10", "2027-01-01")).toBe(true)
    expect(isStaleInstance(once, "2027-01-10", "2027-02-01")).toBe(false)
  })

  it("picks one event type per tab", () => {
    const types = [{ id: "mh", tab: "bible_study" }, { id: "sr", tab: "bible_study" }]
    expect(canonicalTypeByTab(types, [])).toEqual({ bible_study: "mh" })
    expect(canonicalTypeByTab(types, [{ event_type_id: "sr", updated_at: "2026-01-01" }])).toEqual({ bible_study: "sr" })
  })
})
