import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { verifyAuthFromCookies } from "@/lib/auth-checks"
import { rateLimitByIp } from "@/lib/rate-limit"
import { ApiError } from "@/lib/api-response"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  // Generous limit: a whole congregation can share one Wi-Fi address
  const rateLimit = rateLimitByIp(req, {
    maxRequests: 300,
    windowMs: 60 * 60 * 1000,
    namespace: "signup-slug",
  })

  if (!rateLimit.allowed) {
    return ApiError.tooManyRequests()
  }

  const { slug } = await params
  if (!slug || slug.length < 4) {
    return ApiError.notFound()
  }

  const isPreview = req.nextUrl.searchParams.get("preview") === "1"
  const supabase = createClient(supabaseUrl, supabaseServiceKey)

  // Check if user is authenticated admin
  const auth = await verifyAuthFromCookies()
  const isAdmin = auth.authorized && (auth.role === "super_admin" || auth.role === "admin")

  const { data: form } = await supabase
    .from("signup_forms")
    .select("id, title, description, theme, fields, status, visibility, member_autocomplete, show_responses, auto_close_date, max_submissions, hidden_custom_items, muted, target_year")
    .eq("slug", slug)
    .single()

  // Allow preview of draft/closed forms with ?preview=1
  if (!form || (!isPreview && form.status !== "active")) {
    return ApiError.notFound()
  }

  // Only close if admin set an explicit auto_close_date
  if (form.auto_close_date) {
    const closeDay = new Date(form.auto_close_date + "T23:59:59")
    if (new Date() > closeDay) {
      return ApiError.gone("This signup has ended")
    }
  }

  // Fetch responses if visibility is public and show_responses is enabled
  const showResponses = form.show_responses !== false
  let responses: { id: string; data: Record<string, unknown>; created_at: string; member_id: string | null }[] = []
  if (form.visibility === "public_link" && showResponses) {
    // No join on members: typed names have no member_id and must still be listed
    const { data: resps, error } = await supabase
      .from("signup_responses")
      .select("id, data, created_at, member_id")
      .eq("form_id", form.id)
      .order("created_at", { ascending: true })
      .limit(1000)

    if (error) {
      return ApiError.internalError("Failed to load signups")
    }
    responses = resps ?? []
  }

  return NextResponse.json({
    form: {
      id: form.id,
      title: form.title,
      description: form.description,
      theme: form.theme,
      fields: form.fields,
      visibility: form.visibility,
      member_autocomplete: form.member_autocomplete,
      show_responses: showResponses,
      hidden_custom_items: form.hidden_custom_items || {},
      muted: form.muted || false,
      target_year: form.target_year,
    },
    responses,
    responseCount: responses.length,
    isAdmin,
  })
}
