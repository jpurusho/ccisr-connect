import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { createHash } from "crypto"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const IP_SALT = process.env.SIGNUP_IP_SALT || "ccisr-signup-default-salt"

function hashIp(ip: string): string {
  return createHash("sha256").update(ip + IP_SALT).digest("hex").slice(0, 16)
}

function maskPhone(phone: string | null): string | undefined {
  if (!phone) return undefined
  const digits = phone.replace(/\D/g, "")
  if (digits.length < 4) return undefined
  return `***-***-${digits.slice(-4)}`
}

export async function POST(req: NextRequest) {
  let body: { formId?: string; query?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const { formId, query } = body
  if (!formId || !query || query.length < 3) {
    return NextResponse.json({ results: [] })
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey)
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
  const ipHash = hashIp(ip)

  // Rate limit: max 50 lookups per form per minute (best effort — table may not exist yet)
  try {
    const oneMinAgo = new Date(Date.now() - 60 * 1000).toISOString()
    const { count } = await supabase
      .from("signup_rate_limits")
      .select("*", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .eq("form_id", formId)
      .gte("attempt_at", oneMinAgo)

    if ((count ?? 0) >= 50) {
      return NextResponse.json({ results: [] })
    }
    await supabase.from("signup_rate_limits").insert({ ip_hash: ipHash, form_id: formId })
  } catch { /* rate limit table may not exist — proceed without limiting */ }

  // Verify form exists and has member_autocomplete enabled
  const { data: form } = await supabase
    .from("signup_forms")
    .select("id, member_autocomplete, status")
    .eq("id", formId)
    .single()

  if (!form || !form.member_autocomplete) {
    return NextResponse.json({ results: [] })
  }

  if (form.status !== "active") {
    return NextResponse.json({ results: [] })
  }

  // Search members by name or phone — return minimal data only
  const searchQuery = query.trim()
  const digitsOnly = searchQuery.replace(/\D/g, "")

  let members: any[] = []

  if (digitsOnly.length >= 3) {
    // Phones are stored with formatting, so page through everyone and match digits here
    const PAGE = 1000
    const needle = searchQuery.toLowerCase()
    for (let from = 0; members.length < 5; from += PAGE) {
      const { data: page } = await supabase
        .from("members")
        .select("id, full_name, cell_phone, email, family_id")
        .eq("is_active", true)
        .not("cell_phone", "is", null)
        .order("full_name")
        .range(from, from + PAGE - 1)

      members.push(...(page || []).filter(m =>
        m.full_name.toLowerCase().includes(needle) ||
        (m.cell_phone || "").replace(/\D/g, "").includes(digitsOnly)
      ))
      if (!page || page.length < PAGE) break
    }
    members = members.slice(0, 5)
  } else {
    // Name-only search
    const { data: nameMembers } = await supabase
      .from("members")
      .select("id, full_name, cell_phone, email, family_id")
      .eq("is_active", true)
      .ilike("full_name", `%${searchQuery}%`)
      .limit(5)

    members = nameMembers || []
  }

  if (!members || members.length === 0) {
    return NextResponse.json({ results: [] })
  }

  // Fetch addresses for matched families (city only)
  const familyIds = [...new Set(members.map((m) => m.family_id).filter(Boolean))]
  const { data: addresses } = familyIds.length > 0
    ? await supabase
        .from("addresses")
        .select("family_id, city, state, street, zip")
        .in("family_id", familyIds)
        .eq("is_current", true)
    : { data: [] }

  const addrMap = new Map<string, { city?: string; state?: string; street?: string; zip?: string }>()
  for (const a of addresses ?? []) {
    addrMap.set(a.family_id, { city: a.city, state: a.state, street: a.street, zip: a.zip })
  }

  const results = members.map((m) => {
    const addr = addrMap.get(m.family_id)
    return {
      id: m.id,
      name: m.full_name,
      maskedPhone: maskPhone(m.cell_phone),
      city: addr?.city || undefined,
      address: addr ? [addr.street, addr.city, addr.state, addr.zip].filter(Boolean).join(", ") : undefined,
      addressParts: addr ? { street: addr.street || "", city: addr.city || "", state: addr.state || "", zip: addr.zip || "" } : undefined,
      phone: m.cell_phone || undefined,
      email: m.email || undefined, // Include email for auto-fill
    }
  })

  return NextResponse.json({ results })
}
