import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { ApiError } from "@/lib/api-response"
import { isPastEvent } from "@/lib/emails/schedule"
import { EMAIL_PREFIX } from "@/lib/emails/service"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization")
  const cronSecret = process.env.CRON_SECRET

  if (!cronSecret) {
    return ApiError.internalError("CRON_SECRET not configured")
  }

  if (authHeader !== `Bearer ${cronSecret}`) {
    return ApiError.unauthorized()
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey)
  const now = new Date().toISOString()

  const { data: dispatches, error } = await supabase
    .from("dispatch_queue")
    .select("id, template_type")
    .eq("status", "approved")
    .lte("scheduled_at", now)
    .limit(10)

  if (error || !dispatches || dispatches.length === 0) {
    return NextResponse.json({ sent: 0 })
  }

  let sentCount = 0
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin

  // A reminder for an event that has already happened must not go out, for
  // instance after a missed run. Cancel those instead.
  const emailIds = dispatches
    .filter((d) => d.template_type?.startsWith(EMAIL_PREFIX))
    .map((d) => d.template_type!.slice(EMAIL_PREFIX.length))
  const expired = new Set<string>()
  if (emailIds.length > 0) {
    const { data: emails, error: emailError } = await supabase
      .from("composed_instances")
      .select("id, form_data")
      .in("id", emailIds)
    // Without the event dates nothing is safe to send; try again next run.
    if (emailError) return ApiError.internalError("Could not check event dates")
    const today = now.slice(0, 10)
    for (const email of emails ?? []) {
      if (isPastEvent(email.form_data?._email?.eventDate, today)) expired.add(EMAIL_PREFIX + email.id)
    }
  }

  for (const d of dispatches) {
    if (d.template_type && expired.has(d.template_type)) {
      await supabase.from("dispatch_queue").update({ status: "cancelled" }).eq("id", d.id)
      continue
    }
    try {
      const res = await fetch(`${baseUrl}/api/dispatch/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-server-secret": cronSecret, // Bypass CSRF for server-to-server calls
        },
        body: JSON.stringify({ dispatchId: d.id }),
      })
      if (res.ok) sentCount++
    } catch {
      // Individual send failures are handled by the send endpoint
    }
  }

  return NextResponse.json({ sent: sentCount, checked: dispatches.length })
}
