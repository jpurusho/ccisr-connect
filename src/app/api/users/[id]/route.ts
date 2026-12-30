import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { verifyAuthFromCookies } from "@/lib/auth-checks"
import { requireCsrfToken } from "@/lib/csrf"

/** Remove a user's access. Deleting the auth user cascades to app_users. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const csrfError = await requireCsrfToken(req)
  if (csrfError) return csrfError

  const auth = await verifyAuthFromCookies()
  if (!auth.authorized) return auth.error!
  if (auth.role !== "super_admin") {
    return NextResponse.json({ error: "Only a Super Admin can remove users" }, { status: 403 })
  }

  const { id } = await params
  if (id === auth.userId) {
    return NextResponse.json({ error: "You cannot remove yourself" }, { status: 400 })
  }

  const { error } = await createAdminClient().auth.admin.deleteUser(id)
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  return NextResponse.json({ success: true })
}
