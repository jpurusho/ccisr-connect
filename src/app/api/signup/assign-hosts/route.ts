import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { requireCsrfToken } from "@/lib/csrf"
import type { SignupHostAssignmentRequest } from "@/types/api"

interface AssignmentRow {
  date: string
  familyId: string
  responseId: string
}

export async function POST(req: NextRequest) {
  // CSRF protection
  const csrfError = await requireCsrfToken(req)
  if (csrfError) {
    return csrfError
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const { eventId, assignments } = body as { eventId: string; assignments: AssignmentRow[] }

  if (!eventId || !assignments?.length) {
    return NextResponse.json({ error: "eventId and assignments required" }, { status: 400 })
  }

  const results = { created: 0, updated: 0, skipped: 0 }
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" })
  const fail = (date: string, message: string) =>
    NextResponse.json({ error: `Could not assign ${date}: ${message}` }, { status: 500 })

  for (const a of assignments) {
    const { data: existing, error: readError } = await supabase
      .from("event_instances")
      .select("id, status, host_family_id")
      .eq("event_id", eventId)
      .eq("instance_date", a.date)
      .returns<{ id: string; status: string | null; host_family_id: string | null }[]>()
      .maybeSingle()

    if (readError) return fail(a.date, readError.message)

    // Never revive a cancelled date, replace a host, or change the past
    if (a.date < today || existing?.status === "cancelled" || existing?.host_family_id) {
      results.skipped++
      continue
    }

    const values = { host_family_id: a.familyId, signup_response_id: a.responseId, status: "confirmed" }
    const { data: written, error: writeError } = existing
      ? await supabase.from("event_instances").update(values as never).eq("id", existing.id).select("id")
      : await supabase.from("event_instances").insert({ event_id: eventId, instance_date: a.date, ...values } as never).select("id")

    if (writeError) return fail(a.date, writeError.message)
    if (!written?.length) return fail(a.date, "you do not have permission to change the calendar")
    results[existing ? "updated" : "created"]++

    const { error: markError } = await supabase
      .from("signup_responses")
      .update({ assigned_at: new Date().toISOString(), assigned_event_id: eventId } as never)
      .eq("id", a.responseId)
    if (markError) return fail(a.date, markError.message)
  }

  return NextResponse.json({ success: true, ...results })
}
