/* eslint-disable @typescript-eslint/no-explicit-any */
// Drives the real Emails page and editor against an in-memory database.
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fakeDb } from "@/test/fake-db"
import EmailsPage from "@/app/(dashboard)/emails/page"

const state = vi.hoisted(() => ({ db: null as any, send: null as any }))

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: state.db.from,
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}))
vi.mock("@/lib/client-csrf", () => ({ fetchWithCsrf: (...args: unknown[]) => state.send(...args) }))
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }))

beforeEach(() => {
  state.db = fakeDb({
    email_templates: [
      { id: "t1", name: "Christmas", subject_template: "Christmas Service", body_template: JSON.stringify({ title: "Christmas", body: "Come along" }), style_settings: null, is_active: true, is_default: false },
    ],
    smtp_configs: [{ id: "s1", name: "Church", from_email: "church@example.test", is_active: true }],
    mailing_lists: [{ id: "m1", name: "Everyone" }],
    signup_forms: [],
  })
  state.send = vi.fn(async () => ({ ok: true }))
  vi.spyOn(window, "confirm").mockReturnValue(true)
  window.history.replaceState(null, "", "/emails")
})

describe("Emails page", () => {
  it("creates an email from a template and sends it to the chosen list", async () => {
    render(<EmailsPage />)
    await screen.findByText("No emails yet.")

    fireEvent.click(screen.getAllByRole("button", { name: /new email/i })[0])
    fireEvent.click(await screen.findByRole("button", { name: "Christmas" }))

    expect((await screen.findByLabelText("Subject")) as HTMLInputElement).toHaveProperty("value", "Christmas Service")
    fireEvent.change(screen.getByLabelText("Send from"), { target: { value: "s1" } })
    fireEvent.change(screen.getByLabelText("Mailing list"), { target: { value: "m1" } })
    fireEvent.click(screen.getByRole("button", { name: /send now/i }))

    await waitFor(() => expect(state.send).toHaveBeenCalledTimes(1))
    const [sent] = state.db.tables.dispatch_queue
    expect(sent).toMatchObject({ subject: "Christmas Service", mailing_list_id: "m1", smtp_config_id: "s1" })
    expect(sent.body_html).toContain("Come along")
    // The template itself is untouched.
    expect(state.db.tables.email_templates[0].subject_template).toBe("Christmas Service")
  })

  it("does not send without an account", async () => {
    window.history.replaceState(null, "", "/emails?new=1")
    render(<EmailsPage />)
    fireEvent.click(await screen.findByRole("button", { name: "Christmas" }))
    fireEvent.click(await screen.findByRole("button", { name: /send now/i }))
    expect(state.send).not.toHaveBeenCalled()
    expect(state.db.tables.dispatch_queue).toHaveLength(0)
  })
})
