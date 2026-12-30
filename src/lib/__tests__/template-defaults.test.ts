import { describe, expect, it } from "vitest"
import { draftOverrides, extractCommonFields, pickDefaultTemplates } from "@/lib/template-defaults"

describe("draftOverrides", () => {
  const template = { message: "Welcome", primaryColor: "#000000" }

  it("drops presentation fields that still match the template", () => {
    const form = { ...extractCommonFields(template), date: "Friday", hostNames: "Family" }
    expect(draftOverrides(form, template)).toEqual({ date: "Friday", hostNames: "Family" })
  })

  it("keeps changes, including clearing a template value", () => {
    const form = { ...extractCommonFields(template), message: "", primaryColor: "#ff0000" }
    expect(draftOverrides(form, template)).toEqual({ message: "", primaryColor: "#ff0000" })
  })

  it("lets a later template edit show through", () => {
    const stored = draftOverrides({ ...extractCommonFields(template), message: "This week only" }, template)
    const merged = { ...{ message: "Welcome", primaryColor: "#111111" }, ...stored }
    expect(merged).toEqual({ message: "This week only", primaryColor: "#111111" })
  })
})

describe("pickDefaultTemplates", () => {
  it("keeps the most recently updated row per event type, in any order", () => {
    const rows = [
      { id: "new", event_type_id: "a", updated_at: "2026-02-01" },
      { id: "old", event_type_id: "a", updated_at: "2026-01-01" },
      { id: "only", event_type_id: "b", updated_at: null },
    ]
    expect(pickDefaultTemplates(rows).map((r) => r.id)).toEqual(["new", "only"])
    expect(pickDefaultTemplates([...rows].reverse()).map((r) => r.id).sort()).toEqual(["new", "only"])
  })
})
