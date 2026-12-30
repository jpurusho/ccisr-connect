import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { redactAuditChanges } from "@/lib/signup/redact"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params
  const session = await createClient()
  // Anonymous visitors have no row access, so read with the admin client and check the flag ourselves
  const supabase = createAdminClient()

  // Fetch the form to get its ID and audit visibility setting
  const { data: formData } = await supabase
    .from("signup_forms")
    .select("id, title, fields, show_audit_logs_public")
    .eq("slug", slug)
    .single()

  if (!formData) {
    return NextResponse.json({ error: "Form not found" }, { status: 404 })
  }

  // Type assertion for the new column (TypeScript doesn't know about it yet)
  const form = formData as unknown as { id: string; title: string; fields?: { id: string; type: string }[]; show_audit_logs_public?: boolean }

  // Check if user is authenticated
  const { data: { user } } = await session.auth.getUser()
  const isAuthenticated = !!user

  // If audit logs are not public and user is not authenticated, return empty
  if (!form.show_audit_logs_public && !isAuthenticated) {
    return NextResponse.json({ logs: [] })
  }

  // Fetch audit logs for removals AND updates related to this form
  const { data: auditLogs } = await supabase
    .from("audit_log")
    .select("id, action, entity_id, changes, created_at")
    .in("action", ["signup_response_self_removed", "signup_response_updated"])
    .eq("entity_type", "signup_responses")
    .order("created_at", { ascending: false })
    .limit(100)

  // Filter by formId in the changes JSONB field
  const phoneFieldIds = (form.fields ?? []).filter((f) => f.type === "phone").map((f) => f.id)
  const relevantLogs = ((auditLogs || []) as { changes: Record<string, unknown> | null }[])
    .filter((log) => log.changes?.formId === form.id)
    .map((log) => ({ ...log, changes: redactAuditChanges(log.changes!, phoneFieldIds, isAuthenticated) }))

  return NextResponse.json({ logs: relevantLogs })
}
