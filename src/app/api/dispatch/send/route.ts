import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import nodemailer, { type SendMailOptions } from "nodemailer"
import { rateLimitByIp } from "@/lib/rate-limit"
import { ApiError, successResponse } from "@/lib/api-response"
import { dispatchSendSchema, validateRequest } from "@/lib/validation-schemas"
import { requireCsrfToken } from "@/lib/csrf"
import { verifyAdminFromCookies } from "@/lib/auth-checks"
import type { EmailRecipients, SmtpConfig, RecipientType } from "@/types/api"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

export async function POST(req: NextRequest) {
  // Server-to-server calls (cron/scheduled) can bypass CSRF with server secret
  const serverSecret = req.headers.get("x-server-secret")
  const isServerCall = serverSecret && serverSecret === process.env.CRON_SECRET

  // CSRF protection (only for browser-based requests)
  if (!isServerCall) {
    const csrfError = await requireCsrfToken(req)
    if (csrfError) {
      return csrfError
    }
  }

  // Verify admin authorization (only for browser-based requests)
  // Server calls are already authenticated via CRON_SECRET
  if (!isServerCall) {
    const auth = await verifyAdminFromCookies()
    if (!auth.authorized) {
      return auth.error
    }
  }

  // Rate limiting: 30 requests per 5 minutes per IP. The scheduled job is exempt,
  // otherwise a busy morning of due email in one morning would be refused.
  const rateLimit = isServerCall ? { allowed: true } : rateLimitByIp(req, {
    maxRequests: 30,
    windowMs: 5 * 60 * 1000,
    namespace: "dispatch-send",
  })

  if (!rateLimit.allowed) {
    return ApiError.tooManyRequests()
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return ApiError.badRequest("Invalid JSON")
  }

  // Validate request body
  const validation = validateRequest(dispatchSendSchema, body)
  if (!validation.success) {
    return ApiError.badRequest(validation.error)
  }

  const { dispatchId } = validation.data

  const supabase = createClient(supabaseUrl, supabaseServiceKey)

  // Fetch the dispatch record
  const { data: dispatch, error: fetchErr } = await supabase
    .from("dispatch_queue")
    .select("*")
    .eq("id", dispatchId)
    .single()

  if (fetchErr || !dispatch) {
    return ApiError.notFound(fetchErr?.message || "Dispatch not found")
  }

  if (dispatch.status === "sent") {
    return ApiError.badRequest("Already sent")
  }

  if (dispatch.status === "cancelled") {
    return ApiError.badRequest("Dispatch is cancelled")
  }

  // Claim the row in one step, so two tabs or the daily job can't both send it
  const { data: claimed, error: claimErr } = await supabase
    .from("dispatch_queue")
    .update({ status: "sending" } as never)
    .eq("id", dispatchId)
    .in("status", ["pending", "previewed", "approved", "failed"])
    .select("id")
  if (claimErr) {
    return ApiError.internalError(claimErr.message)
  }
  if (!claimed?.length) {
    return ApiError.conflict("This email is already being sent")
  }

  const fail = (message: string) =>
    supabase
      .from("dispatch_queue")
      .update({ status: "failed", error_message: message } as never)
      .eq("id", dispatchId)

  // Fetch SMTP config
  if (!dispatch.smtp_config_id) {
    await fail("No SMTP account configured")
    return ApiError.badRequest("No SMTP account configured")
  }

  const { data: smtp, error: smtpErr } = await supabase
    .from("smtp_configs")
    .select("*")
    .eq("id", dispatch.smtp_config_id)
    .single()

  if (smtpErr || !smtp) {
    await fail("SMTP config not found")
    return ApiError.notFound("SMTP config not found")
  }

  // Fetch recipients from mailing list
  const recipients: EmailRecipients = {
    to: [],
    cc: [],
    bcc: [],
  }

  if (dispatch.mailing_list_id) {
    const { data: members, error: membersErr } = await supabase
      .from("mailing_list_members")
      .select("external_email, recipient_type, members(email)")
      .eq("mailing_list_id", dispatch.mailing_list_id)

    // A partial list must never be sent and recorded as complete
    if (membersErr) {
      await fail(`Could not load the mailing list: ${membersErr.message}`)
      return ApiError.internalError("Could not load the mailing list")
    }

    if (members) {
      for (const m of members as unknown as Array<{
        external_email: string | null
        recipient_type: "to" | "cc" | "bcc"
        members: { email: string | null } | null
      }>) {
        const email = m.external_email || m.members?.email
        if (email) {
          recipients[m.recipient_type].push(email)
        }
      }
    }

    // Also check google_group_email on the mailing list (but skip if already in TO/CC/BCC)
    const { data: mlData, error: mlErr } = await supabase
      .from("mailing_lists")
      .select("google_group_email")
      .eq("id", dispatch.mailing_list_id)
      .single()

    if (mlErr) {
      await fail(`Could not load the mailing list: ${mlErr.message}`)
      return ApiError.internalError("Could not load the mailing list")
    }

    if (mlData?.google_group_email) {
      const groupEmails = mlData.google_group_email
        .split(",")
        .map((e: string) => e.trim())
        .filter(Boolean)

      // Only add if not already in recipients (avoid duplicates between google_group_email and mailing_list_members)
      const allExisting = [...recipients.to, ...recipients.cc, ...recipients.bcc]
      for (const email of groupEmails) {
        if (!allExisting.includes(email)) {
          recipients.to.push(email)
        }
      }
    }
  }

  // Add extra comma-separated recipients stored on the dispatch record
  if (dispatch.additional_recipients && typeof dispatch.additional_recipients === "string") {
    const extras = dispatch.additional_recipients.split(",").map((e: string) => e.trim()).filter(Boolean)
    recipients.to.push(...extras)
  }

  const allRecipients = [...recipients.to, ...recipients.cc, ...recipients.bcc]
  if (allRecipients.length === 0) {
    await fail("No recipients found")
    return ApiError.badRequest("No recipients found")
  }

  // Create SMTP transport
  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: {
        user: smtp.username,
        pass: smtp.encrypted_password,
      },
    })

    const mailOptions: SendMailOptions = {
      from: smtp.from_name
        ? `"${smtp.from_name}" <${smtp.from_email}>`
        : smtp.from_email,
      subject: dispatch.subject,
      html: dispatch.body_html,
    }

    if (recipients.to.length > 0) mailOptions.to = recipients.to.join(", ")
    if (recipients.cc.length > 0) mailOptions.cc = recipients.cc.join(", ")
    if (recipients.bcc.length > 0) mailOptions.bcc = recipients.bcc.join(", ")

    await transporter.sendMail(mailOptions)

    // Mark as sent
    await supabase
      .from("dispatch_queue")
      .update({
        status: "sent",
        sent_at: new Date().toISOString(),
        error_message: null,
      } as never)
      .eq("id", dispatchId)

    // Save to dispatch_history
    await supabase.from("dispatch_history").insert({
      dispatch_id: dispatchId,
      full_snapshot: {
        subject: dispatch.subject,
        body_html: dispatch.body_html,
        recipients: allRecipients,
        smtp_account: smtp.name,
        from: smtp.from_email,
        template_type: dispatch.template_type ?? null,
        week_start: dispatch.week_start ?? null,
        mailing_list_id: dispatch.mailing_list_id ?? null,
        additional_recipients: dispatch.additional_recipients ?? null,
      },
      sent_at: new Date().toISOString(),
    } as never)

    // Audit log
    await supabase.from("audit_log").insert({
      action: "email_sent",
      entity_type: "dispatch_queue",
      entity_id: dispatchId,
      changes: {
        subject: dispatch.subject,
        recipientCount: allRecipients.length,
        smtpAccount: smtp.name,
      },
    } as never)

    return successResponse({
      success: true,
      recipientCount: allRecipients.length,
    })
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Unknown SMTP error"

    await fail(errorMessage)

    return ApiError.internalError(errorMessage)
  }
}
