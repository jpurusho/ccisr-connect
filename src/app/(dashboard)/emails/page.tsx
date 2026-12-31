"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { addDays, endOfWeek, format, startOfWeek } from "date-fns"
import { toast } from "sonner"
import { Copy, Mail, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  EmailEditorSheet,
  type ListOption,
  type SenderOption,
  type SignupOption,
} from "@/components/emails/email-editor-sheet"
import { createClient } from "@/lib/supabase/client"
import { eventKey, loadEventDetails } from "@/lib/emails/event-details"
import { logAudit } from "@/lib/audit"
import { getWeekDays } from "@/lib/dashboard-types"
import { emailState, isWaiting, type EmailState, isOverdue } from "@/lib/emails/schedule"
import {
  duplicateEmail,
  listEmails,
  newEmail,
  newEventEmail,
  removeEmail,
  type Email,
  type EmailTemplate,
  type EmailWithSends,
  type SmartContext,
  emailName,
} from "@/lib/emails/service"

type TemplateRow = EmailTemplate & { is_active: boolean }

const GROUPS: { title: string; states: EmailState[] }[] = [
  { title: "Scheduled", states: ["scheduled"] },
  { title: "Drafts", states: ["draft"] },
  { title: "Sent", states: ["sent"] },
  { title: "Past events and archived", states: ["past", "archived"] },
]

/** This week's birthdays and anniversaries, for templates with smart sections. */
async function loadSmartContext(): Promise<SmartContext> {
  const db = createClient()
  const start = startOfWeek(new Date(), { weekStartsOn: 0 })
  const end = endOfWeek(new Date(), { weekStartsOn: 0 })
  const days = getWeekDays(start, addDays(end, 0))
  const inWeek = new Set(days.map((d) => `${d.month}-${d.day}`))
  const months = [...new Set(days.map((d) => d.month))]

  const [members, anniversaries] = await Promise.all([
    db
      .from("members")
      .select("full_name, birth_month, birth_day, family:families!family_id(is_active)")
      .eq("is_active", true)
      .in("birth_month", months)
      .returns<{ full_name: string; birth_month: number; birth_day: number; family: { is_active: boolean } | null }[]>(),
    db
      .from("wedding_anniversaries")
      .select("anniversary_month, anniversary_day, family:families!family_id(is_active), husband:members!husband_member_id(full_name, is_active), wife:members!wife_member_id(full_name, is_active)")
      .in("anniversary_month", months)
      .returns<{ anniversary_month: number; anniversary_day: number; family: { is_active: boolean } | null; husband: { full_name: string; is_active: boolean } | null; wife: { full_name: string; is_active: boolean } | null }[]>(),
  ])

  return {
    eventTitle: "",
    eventDate: null,
    eventTime: null,
    topic: null,
    locations: [],
    virtual: null,
    birthdays: (members.data ?? [])
      .filter((m) => m.family?.is_active !== false && inWeek.has(`${m.birth_month}-${m.birth_day}`))
      .map((m) => ({ name: m.full_name, date: `${m.birth_month}/${m.birth_day}` })),
    anniversaries: (anniversaries.data ?? [])
      .filter((a) => a.family?.is_active !== false && a.husband?.is_active && a.wife?.is_active && inWeek.has(`${a.anniversary_month}-${a.anniversary_day}`))
      .map((a) => ({ names: `${a.husband!.full_name} & ${a.wife!.full_name}`, date: `${a.anniversary_month}/${a.anniversary_day}` })),
    helpers: [],
    upcomingEvents: [],
    weekLabel: `${format(start, "MMM d")} – ${format(end, "MMM d")}`,
    primaryColor: null,
    style: null,
  }
}

export default function EmailsPage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [emails, setEmails] = useState<EmailWithSends[]>([])
  const [templates, setTemplates] = useState<TemplateRow[]>([])
  const [smtpConfigs, setSmtpConfigs] = useState<SenderOption[]>([])
  const [mailingLists, setMailingLists] = useState<ListOption[]>([])
  const [signupForms, setSignupForms] = useState<SignupOption[]>([])
  const [smartContext, setSmartContext] = useState<SmartContext>(null)
  const [choosing, setChoosing] = useState(false)
  const [editing, setEditing] = useState<Email | null>(null)

  const load = useCallback(async () => {
    const db = createClient()
    const [list, tmpl, smtp, ml, forms] = await Promise.all([
      listEmails(db),
      db.from("email_templates").select("id, name, subject_template, body_template, style_settings, is_active").eq("is_default", false).order("name").returns<TemplateRow[]>(),
      db.from("smtp_configs").select("id, name, from_email").eq("is_active", true).order("name").returns<SenderOption[]>(),
      db.from("mailing_lists").select("id, name").order("name").returns<ListOption[]>(),
      db.from("signup_forms").select("id, title, slug").eq("status", "active").order("title").returns<SignupOption[]>(),
    ])
    setEmails(list)
    setTemplates((tmpl.data ?? []).filter((t) => t.is_active !== false))
    setSmtpConfigs(smtp.data ?? [])
    setMailingLists(ml.data ?? [])
    setSignupForms(forms.data ?? [])
    return { list, templates: tmpl.data ?? [] }
  }, [])

  // Open from a link: ?new=1, ?open=<id>, or ?eventId=<id>&date=<yyyy-MM-dd>
  useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        const { list, templates } = await load()
        if (cancelled) return
        const params = new URLSearchParams(window.location.search)
        const open = list.find((e) => e.id === params.get("open"))
        const eventId = params.get("eventId")
        const date = params.get("date")
        if (open) {
          setEditing(open)
        } else if (eventId && date) {
          // Already made an email for this date? Reopen it.
          const existing = list.find((e) => e.isActive && e.meta.event?.key === eventKey(eventId, date))
          if (existing) {
            setEditing(existing)
          } else {
            const details = await loadEventDetails(createClient(), eventId, date)
            if (!details) throw new Error("That event could not be found.")
            const previous = list.find((e) => e.meta.event?.typeId === details.eventTypeId)
            const template = templates.find((t) => t.id === details.templateId)
            if (!cancelled) setEditing(newEventEmail(template, details, previous))
          }
        } else if (params.get("new")) {
          setChoosing(true)
        }
        if (params.size > 0) window.history.replaceState(null, "", "/emails")
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load emails")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    init()
    return () => { cancelled = true }
  }, [load])

  // Loaded for any open email: a template picked in the editor may need it.
  const needsSmart = !!editing
  useEffect(() => {
    if (needsSmart && !smartContext) loadSmartContext().then(setSmartContext)
  }, [needsSmart, smartContext])

  const refresh = () => { load().catch((err) => toast.error(err.message)) }

  async function handleRemove(email: EmailWithSends) {
    const scheduled = email.sends.filter(isWaiting).length
    const warning = scheduled ? ` ${scheduled} scheduled send(s) will be cancelled.` : ""
    if (!confirm(`Remove "${emailName(email)}"?${warning} Anything already sent stays in history.`)) return
    try {
      const outcome = await removeEmail(createClient(), email)
      toast.success(outcome === "archived" ? "Archived" : "Deleted")
      logAudit(`email_${outcome}`, "composed_instances", email.id, { name: emailName(email) })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove")
    }
    refresh()
  }

  const today = format(new Date(), "yyyy-MM-dd")
  const withState = emails.map((email) => ({
    email,
    state: emailState({ isActive: email.isActive, eventDate: email.meta.eventDate }, email.sends, today),
  }))

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Emails</h1>
          <p className="mt-1 text-muted-foreground">Announcements and one-off emails, with their reminders.</p>
        </div>
        <Button onClick={() => setChoosing(true)} className="min-h-[44px]">
          <Plus className="size-4" />
          New email
        </Button>
      </div>

      <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
        <p><strong className="text-foreground">Announcing something?</strong> Choose New email. No template or event type is needed.</p>
        <p><strong className="text-foreground">Weekly reminders</strong> such as Bible study or the bulletin are on <Link href="/dashboard" className="underline">This Week</Link>.</p>
        <p><strong className="text-foreground">Want a reusable design?</strong> Create it in <Link href="/templates" className="underline">Templates</Link>, then pick it when you start an email.</p>
        <p><strong className="text-foreground">Use again</strong> opens a new copy with the same message and recipients, without the event date. The original and its scheduled sends don&apos;t change, and the copy isn&apos;t sent until you send or schedule it.</p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : emails.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">No emails yet.</p>
      ) : (
        GROUPS.map((group) => {
          const rows = withState.filter((r) => group.states.includes(r.state))
          if (rows.length === 0) return null
          return (
            <section key={group.title} className="space-y-2">
              <h2 className="text-sm font-medium text-muted-foreground">{group.title}</h2>
              {rows.map(({ email }) => {
                const next = email.sends.find(isWaiting)
                const last = [...email.sends].reverse().find((s) => s.status === "sent")
                const failed = email.sends.some((s) => s.status === "failed")
                const overdue = next?.status === "approved" && isOverdue(next.scheduled_at)
                return (
                  <div key={email.id} className="flex flex-wrap items-center justify-end gap-2 rounded-xl border p-3">
                    <button type="button" onClick={() => setEditing(email)} className="flex min-h-[44px] w-full min-w-0 items-center gap-3 text-left sm:w-auto sm:flex-1">
                      <Mail className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{emailName(email)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[
                            email.meta.eventDate && `Event ${format(new Date(`${email.meta.eventDate}T00:00:00`), "MMM d")}`,
                            !overdue && next?.scheduled_at && `Next send ${format(new Date(next.scheduled_at), "EEE, MMM d")}`,
                            last?.sent_at && `Last sent ${format(new Date(last.sent_at), "MMM d")}`,
                            failed && "A send failed",
                          ].filter(Boolean).join(" · ") || (overdue ? "" : "Not sent yet")}
                        </span>
                        {overdue && next?.scheduled_at && (
                          <span className="block text-xs font-medium text-destructive">
                            Not sent, was due {format(new Date(next.scheduled_at), "EEE, MMM d")}. Send it from Dispatch.
                          </span>
                        )}
                      </span>
                    </button>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(duplicateEmail(email))}>
                      <Copy className="size-3.5" />
                      Use again
                    </Button>
                    {email.isActive && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${emailName(email)}`} onClick={() => handleRemove(email)}>
                        <Trash2 className="size-3.5 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                )
              })}
            </section>
          )
        })
      )}

      <Sheet open={choosing} onOpenChange={setChoosing}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>New email</SheetTitle>
            <SheetDescription>Start blank, or from a saved template. Editing the email never changes the template.</SheetDescription>
          </SheetHeader>
          <div className="space-y-2 px-4 pb-4">
            {[null, ...templates].map((t) => (
              <Button
                key={t?.id ?? "blank"}
                variant="outline"
                className="min-h-[44px] w-full justify-start"
                onClick={() => { setChoosing(false); setEditing(newEmail(t)) }}
              >
                {t ? t.name : "Blank email"}
              </Button>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      {editing && (
        <EmailEditorSheet
          key={editing.id}
          email={editing}
          sends={emails.find((e) => e.id === editing.id)?.sends ?? []}
          smtpConfigs={smtpConfigs}
          mailingLists={mailingLists}
          signupForms={signupForms}
          templates={templates}
          smartContext={smartContext}
          onClose={() => setEditing(null)}
          onChanged={refresh}
        />
      )}
    </div>
  )
}
