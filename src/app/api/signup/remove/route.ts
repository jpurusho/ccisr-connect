import { NextRequest, NextResponse } from "next/server"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { getIpHash } from "@/lib/rate-limit"
import { getPhoneLast4 } from "@/lib/validation-schemas"
import { requireValidOrigin } from "@/lib/csrf"
import type { SignupRemoveRequest } from "@/types/api"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

// Check rate limiting: max 5 attempts per hour per IP per form
async function checkRateLimit(supabase: SupabaseClient, ipHash: string, formId: string): Promise<{ allowed: boolean; attempts: number }> {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()

  const { data } = await supabase
    .from("signup_remove_attempts")
    .select("id")
    .eq("ip_hash", ipHash)
    .eq("form_id", formId)
    .gte("attempted_at", oneHourAgo)

  const attempts = data?.length || 0
  return { allowed: attempts < 5, attempts }
}

// Log attempt for rate limiting
async function logAttempt(supabase: SupabaseClient, ipHash: string, formId: string, success: boolean) {
  await supabase.from("signup_remove_attempts").insert({
    ip_hash: ipHash,
    form_id: formId,
    success,
    attempted_at: new Date().toISOString(),
  } as never)
}

// Audit log helper (client-compatible version)
async function logAudit(
  supabase: SupabaseClient,
  action: string,
  entityType: string,
  entityId: string | null,
  changes: Record<string, unknown> | null
) {
  try {
    await supabase.from("audit_log").insert({
      user_id: null, // User-facing action, no authenticated user
      action,
      entity_type: entityType,
      entity_id: entityId,
      changes: changes || null,
    } as never)
  } catch (err) {
    console.error("Failed to write audit log:", action, entityType, err)
  }
}

export async function POST(req: NextRequest) {
  // CSRF protection via Origin/Referer validation
  const originError = requireValidOrigin(req)
  if (originError) {
    return originError
  }

  let body: { responseId?: string; formId?: string; phoneLast4?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const { responseId, formId, phoneLast4 } = body
  if (!responseId || !formId) {
    return NextResponse.json({ error: "responseId and formId required" }, { status: 400 })
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey)
  const ipHash = getIpHash(req)

  // Check rate limiting
  const rateLimit = await checkRateLimit(supabase, ipHash, formId)
  if (!rateLimit.allowed) {
    await logAttempt(supabase, ipHash, formId, false)
    return NextResponse.json(
      { error: "Too many removal attempts. Please try again later." },
      { status: 429 }
    )
  }

  // Fetch the response with its data and member_id
  const { data: response } = await supabase
    .from("signup_responses")
    .select("id, form_id, data, member_id")
    .eq("id", responseId)
    .eq("form_id", formId)
    .single()

  if (!response) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // Fetch form to find the phone field and check muted status
  const { data: form } = await supabase
    .from("signup_forms")
    .select("fields, muted, title")
    .eq("id", formId)
    .single()

  // Without the form we can't check read-only mode or the phone number: don't delete
  if (!form) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // Check if form is muted (read-only mode)
  if (form.muted) {
    await logAttempt(supabase, ipHash, formId, false)
    return NextResponse.json({ error: "This form is currently in read-only mode" }, { status: 403 })
  }

  // Server-side phone verification — match last 4 digits
  let verificationMethod = "none"
  if (phoneLast4) {
    const fields = (form.fields ?? []) as { id: string; type: string }[]
    const phoneField = fields.find((f) => f.type === "phone")
    if (phoneField) {
      const storedPhone = ((response.data as Record<string, unknown>)?.[phoneField.id] as string) || ""
      const storedLast4 = getPhoneLast4(storedPhone)
      const inputLast4 = getPhoneLast4(phoneLast4)
      if (storedLast4 && inputLast4 !== storedLast4) {
        await logAttempt(supabase, ipHash, formId, false)
        return NextResponse.json({ error: "Phone verification failed" }, { status: 403 })
      }
      verificationMethod = "phone"
    }
  } else {
    // If form has a phone field but no phoneLast4 provided, reject
    const fields = (form.fields ?? []) as { id: string; type: string }[]
    const phoneField = fields.find((f) => f.type === "phone")
    if (phoneField) {
      const storedPhone = ((response.data as Record<string, unknown>)?.[phoneField.id] as string) || ""
      if (storedPhone) {
        await logAttempt(supabase, ipHash, formId, false)
        return NextResponse.json({ error: "Phone verification required" }, { status: 403 })
      }
    }
  }

  // Log to audit trail BEFORE deletion (includes full response data for recovery)
  await logAudit(supabase, "signup_response_self_removed", "signup_responses", responseId, {
    formId,
    formTitle: form.title || "Unknown",
    ipHash,
    verificationMethod,
    responseData: response.data, // Full snapshot for recovery
    memberId: response.member_id, // Track if this was a member-linked response
    removedAt: new Date().toISOString(),
  })

  // Perform the deletion
  const { error } = await supabase
    .from("signup_responses")
    .delete()
    .eq("id", responseId)

  if (error) {
    await logAttempt(supabase, ipHash, formId, false)
    return NextResponse.json({ error: "Failed to remove" }, { status: 500 })
  }

  // Log successful attempt
  await logAttempt(supabase, ipHash, formId, true)

  return NextResponse.json({ success: true })
}
