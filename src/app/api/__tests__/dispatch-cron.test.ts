import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { fakeDb } from "@/test/fake-db"
import { GET } from "@/app/api/dispatch/cron/route"

const state = vi.hoisted(() => ({ db: null as ReturnType<typeof fakeDb> | null }))
vi.mock("@supabase/supabase-js", () => ({ createClient: () => state.db }))

const due = "2020-01-01T14:00:00.000Z"

describe("scheduled send job", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-secret"
    state.db = fakeDb({
      composed_instances: [
        { id: "old", form_data: { _email: { eventDate: "2020-01-01" } } },
        { id: "open", form_data: { _email: { eventDate: null } } },
      ],
      dispatch_queue: [
        { id: "a", status: "approved", scheduled_at: due, template_type: "email:old" },
        { id: "b", status: "approved", scheduled_at: due, template_type: "email:open" },
        { id: "c", status: "approved", scheduled_at: due, template_type: "bulletin" },
      ],
    })
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })))
  })

  it("cancels reminders for past events and sends the rest", async () => {
    const res = await GET(new NextRequest("http://localhost/api/dispatch/cron", { headers: { authorization: "Bearer test-secret" } }))
    expect(await res.json()).toMatchObject({ sent: 2 })
    expect(state.db!.tables.dispatch_queue[0].status).toBe("cancelled")
    const sentIds = vi.mocked(fetch).mock.calls.map((c) => JSON.parse(c[1]!.body as string).dispatchId)
    expect(sentIds).toEqual(["b", "c"])
  })
})
