import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { requireCsrfToken } from "@/lib/csrf"
import type { UserRole } from "@/types/api"

export async function POST(req: NextRequest) {
  // CSRF protection
  const csrfError = await requireCsrfToken(req)
  if (csrfError) {
    return csrfError
  }

  // Verify the user is authenticated
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Only a super admin can invite (matches the permissions table in Settings)
  const { data: caller, error: roleError } = await supabase
    .from("app_users")
    .select("role, is_active")
    .eq("id", user.id)
    .single()

  if (roleError || !caller) {
    return NextResponse.json({ error: "User not found" }, { status: 404 })
  }

  if (!caller.is_active) {
    return NextResponse.json({ error: "Account is deactivated" }, { status: 403 })
  }

  if (caller.role !== "super_admin") {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 })
  }

  // Use admin client for privileged operations
  const adminClient = createAdminClient()

  // Parse and validate request body
  let body: { email?: string; display_name?: string; role?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const { email, display_name, role } = body

  if (!email || typeof email !== "string" || !email.trim()) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 })
  }

  if (!role || !["super_admin", "admin", "operator"].includes(role)) {
    return NextResponse.json({ error: "Invalid role specified" }, { status: 400 })
  }

  const trimmedEmail = email.trim().toLowerCase()

  // Check if user already exists
  const { data: existingUser } = await adminClient
    .from("app_users")
    .select("id")
    .eq("email", trimmedEmail)
    .single()

  if (existingUser) {
    return NextResponse.json({ error: "User already exists" }, { status: 409 })
  }

  // Someone who already tried to sign in with Google has an auth account but no access yet
  const { data: authList, error: listErr } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
  if (listErr) {
    return NextResponse.json({ error: listErr.message }, { status: 400 })
  }
  let authId = authList.users.find((u) => u.email?.toLowerCase() === trimmedEmail)?.id
  const createdAuthUser = !authId

  if (!authId) {
    const { data: authUser, error: createErr } = await adminClient.auth.admin.createUser({
      email: trimmedEmail,
      email_confirm: true,
      user_metadata: { full_name: display_name?.trim() || trimmedEmail },
    })

    if (createErr || !authUser.user) {
      return NextResponse.json(
        { error: createErr?.message || "Failed to create auth user" },
        { status: 400 }
      )
    }
    authId = authUser.user.id
  }

  // Create app user record
  const { error: insertErr } = await adminClient.from("app_users").insert({
    id: authId,
    email: trimmedEmail,
    display_name: display_name?.trim() || null,
    role,
    is_active: true,
  } as never)

  if (insertErr) {
    // Roll back the auth user we just made, to avoid orphans
    if (createdAuthUser) await adminClient.auth.admin.deleteUser(authId)
    return NextResponse.json(
      { error: `Failed to create app user: ${insertErr.message}` },
      { status: 400 }
    )
  }

  return NextResponse.json({
    success: true,
    user: {
      id: authId,
      email: trimmedEmail,
      role,
    }
  })
}
