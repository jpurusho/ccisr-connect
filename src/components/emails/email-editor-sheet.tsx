"use client"

import { useMemo, useState } from "react"
import { format } from "date-fns"
import { toast } from "sonner"
import { CalendarClock, Loader2, Save, Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { EmailContentFields } from "./content-fields"
import { createClient } from "@/lib/supabase/client"
import { fetchWithCsrf } from "@/lib/client-csrf"
import { sanitizeHtml } from "@/lib/sanitize-html"
import { logAudit } from "@/lib/audit"
import { enabledSmartSections } from "@/lib/emails/content"
import { isWaiting, scheduleError, isPastEvent } from "@/lib/emails/schedule"
import {
  applyTemplate,
  cancelSend,
  emailHtml,
  saveEmail,
  scheduleSend,
  sendNow,
  type Email,
  type EmailTemplate,
  type EmailWithSends,
  type SmartContext,
  emailName,
} from "@/lib/emails/service"

export interface SenderOption {
  id: string
  name: string
  from_email: string
}

export interface ListOption {
  id: string
  name: string
}

export interface SignupOption {
  id: string
  title: string
  slug: string
}

const selectClass =
  "w-full min-h-[44px] rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-1 focus:ring-ring"

async function deliver(dispatchId: string) {
  const res = await fetchWithCsrf("/api/dispatch/send", {
    method: "POST",
    body: JSON.stringify({ dispatchId }),
  })
  if (res.ok) return { ok: true }
  const body = await res.json().catch(() => null)
  const error = typeof body?.error === "string" ? body.error : body?.error?.message
  return { ok: false, error: error || `Send failed (${res.status})` }
}

export function EmailEditorSheet({
  email: initial,
  sends,
  smtpConfigs,
  mailingLists,
  signupForms,
  templates,
  smartContext,
  onClose,
  onChanged,
}: {
  email: Email
  sends: EmailWithSends["sends"]
  smtpConfigs: SenderOption[]
  mailingLists: ListOption[]
  signupForms: SignupOption[]
  templates: EmailTemplate[]
  smartContext: SmartContext
  onClose: () => void
  onChanged: () => void
}) {
  const [email, setEmail] = useState(initial)
  const [busy, setBusy] = useState<"save" | "send" | "schedule" | null>(null)
  const [label, setLabel] = useState("")
  const [date, setDate] = useState("")
  const [dirty, setDirty] = useState(false)

  const today = format(new Date(), "yyyy-MM-dd")
  const past = !initial.isNew && isPastEvent(initial.meta.eventDate, today)
  const readOnly = past || !initial.isActive
  const html = useMemo(() => emailHtml(email, smartContext), [email, smartContext])
  // Saving before birthdays and anniversaries arrive would drop those sections
  const waitingForData = !smartContext && enabledSmartSections(email.meta.visualConfig).length > 0

  function update(patch: Partial<Email>) {
    setEmail((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  function chooseTemplate(templateId: string) {
    const template = templates.find((t) => t.id === templateId)
    if (!template) return
    const written = email.content.body || email.content.bodyHtml || email.content.flyerSections.length > 0
    if (written && !confirm(`Replace what you have written with “${template.name}”?`)) return
    setEmail(applyTemplate(email, template))
    setDirty(true)
  }

  function close() {
    if (dirty && !confirm("Close without saving your changes?")) return
    onClose()
  }

  function missingForSend(): string | null {
    if (!email.subject.trim()) return "Add a subject."
    if (!email.smtpConfigId) return "Choose the account to send from."
    if (!email.mailingListId && !email.additionalRecipients.trim()) return "Choose a mailing list or type an address."
    if (isPastEvent(email.meta.eventDate, today)) return "The event date has passed."
    return null
  }

  async function run(kind: "save" | "send" | "schedule", action: (db: ReturnType<typeof createClient>, userId: string | null) => Promise<void>) {
    setBusy(kind)
    try {
      const db = createClient()
      const { data: { user } } = await db.auth.getUser()
      await action(db, user?.id ?? null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(null)
      onChanged()
    }
  }

  const handleSave = () =>
    run("save", async (db, userId) => {
      const result = await saveEmail(db, email, userId, smartContext)
      setEmail(result.email)
      setDirty(false)
      const notes = [
        result.updatedSends && `${result.updatedSends} scheduled send(s) updated`,
        result.cancelledSends && `${result.cancelledSends} dated after the event cancelled`,
      ].filter(Boolean)
      toast.success(["Saved", ...notes].join(". "))
      logAudit("email_saved", "composed_instances", email.id, { name: emailName(email) })
    })

  const handleSend = () => {
    const missing = missingForSend()
    if (missing) return toast.error(missing)
    const to = mailingLists.find((m) => m.id === email.mailingListId)?.name
    const target = [to, email.additionalRecipients.trim()].filter(Boolean).join(" + ")
    if (!confirm(`Send this email now to ${target}?`)) return
    run("send", async (db, userId) => {
      setEmail(await sendNow(db, email, userId, smartContext, label, deliver))
      setDirty(false)
      setLabel("")
      toast.success("Sent")
    })
  }

  const handleSchedule = () => {
    const missing = missingForSend() ?? scheduleError(date, email.meta.eventDate, new Date())
    if (missing) return toast.error(missing)
    run("schedule", async (db, userId) => {
      setEmail(await scheduleSend(db, email, userId, smartContext, date, label))
      setDirty(false)
      setDate("")
      setLabel("")
      toast.success("Scheduled")
      logAudit("email_scheduled", "composed_instances", email.id, { name: emailName(email), date })
    })
  }

  const handleCancelSend = (id: string) => {
    if (!confirm("Cancel this scheduled send?")) return
    run("schedule", async (db) => {
      await cancelSend(db, id)
      toast.success("Cancelled")
    })
  }

  function addSignupLink(formId: string) {
    const form = signupForms.find((f) => f.id === formId)
    if (!form) return
    const url = `${window.location.origin}/signup/${form.slug}`
    if (email.content.resourceLinks.some((l) => l.url === url)) return
    update({
      content: {
        ...email.content,
        resourceLinks: [...email.content.resourceLinks, { label: `Sign up: ${form.title}`, url }],
      },
    })
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close() }}>
      <SheetContent side="right" wide className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{initial.isNew ? "New email" : emailName(email)}</SheetTitle>
          <SheetDescription>
            {past
              ? "The event date has passed, so this email can no longer be sent. Use “Use again” on the list to reuse it."
              : "Write it, choose who gets it, then send now or schedule it."}
          </SheetDescription>
        </SheetHeader>

        <div className="grid gap-8 px-4 pb-6 lg:grid-cols-2">
          <fieldset disabled={readOnly || busy !== null} className="min-w-0 space-y-6">
            <section className="space-y-4">
              <h3 className="text-sm font-semibold">1. What it says</h3>
              {sends.length === 0 && templates.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="em-template">Start from a template (optional)</Label>
                  <select id="em-template" className={selectClass} value={email.meta.templateId ?? ""} onChange={(e) => chooseTemplate(e.target.value)}>
                    <option value="" disabled>Choose a template…</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="em-subject">Subject</Label>
                <Input id="em-subject" value={email.subject} onChange={(e) => update({ subject: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="em-eventdate">Event date (optional)</Label>
                <Input
                  id="em-eventdate"
                  type="date"
                  value={email.meta.eventDate ?? ""}
                  onChange={(e) => update({ meta: { ...email.meta, eventDate: e.target.value || null } })}
                />
                <p className="text-xs text-muted-foreground">After this date the email is retired and cannot be sent.</p>
              </div>
              <EmailContentFields
                content={email.content}
                onChange={(partial) => update({ content: { ...email.content, ...partial } })}
              />
              {signupForms.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="em-signup">Add a signup link</Label>
                  <select id="em-signup" className={selectClass} value="" onChange={(e) => addSignupLink(e.target.value)}>
                    <option value="">Choose a signup form…</option>
                    {signupForms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
                  </select>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">2. Who gets it</h3>
              <div className="space-y-1.5">
                <Label htmlFor="em-from">Send from</Label>
                <select id="em-from" className={selectClass} value={email.smtpConfigId} onChange={(e) => update({ smtpConfigId: e.target.value })}>
                  <option value="">Choose an account…</option>
                  {smtpConfigs.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.from_email})</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="em-to">Mailing list</Label>
                <select id="em-to" className={selectClass} value={email.mailingListId} onChange={(e) => update({ mailingListId: e.target.value })}>
                  <option value="">None</option>
                  {mailingLists.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="em-extra">Other addresses (comma separated)</Label>
                <Input id="em-extra" value={email.additionalRecipients} onChange={(e) => update({ additionalRecipients: e.target.value })} />
                <p className="text-xs text-muted-foreground">To test, leave the list as None and type your own address.</p>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">3. When</h3>
              <div className="space-y-1.5">
                <Label htmlFor="em-label">Subject label (optional)</Label>
                <Input id="em-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Reminder" />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Button onClick={handleSend} disabled={waitingForData} className="min-h-[44px]">
                  {busy === "send" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send now
                </Button>
                <div className="space-y-1.5">
                  <Label htmlFor="em-date">Or on a date</Label>
                  <Input id="em-date" type="date" min={today} max={email.meta.eventDate ?? undefined} value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <Button variant="outline" onClick={handleSchedule} disabled={waitingForData} className="min-h-[44px]">
                  {busy === "schedule" ? <Loader2 className="size-4 animate-spin" /> : <CalendarClock className="size-4" />}
                  Schedule
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Scheduled emails go out automatically in the early morning (California time) of that date. Add as many dates as you like.
              </p>
            </section>

            <Button variant="secondary" onClick={handleSave} disabled={waitingForData} className="min-h-[44px]">
              {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save without sending
            </Button>
          </fieldset>

          <div className="min-w-0 space-y-4 lg:sticky lg:top-16 lg:self-start">
            {sends.length > 0 && (
              <section className="space-y-2 rounded-lg border p-3">
                <h3 className="text-sm font-semibold">Sends</h3>
                {sends.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 text-sm">
                    <span className="w-24 shrink-0 text-xs text-muted-foreground">
                      {s.sent_at || s.scheduled_at ? format(new Date((s.sent_at ?? s.scheduled_at)!), "EEE, MMM d") : ""}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{s.subject}</span>
                    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">
                      {s.status === "approved" ? "scheduled" : s.status === "pending" ? "needs approval" : s.status}
                    </span>
                    {isWaiting(s) && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Cancel send: ${s.subject}`} onClick={() => handleCancelSend(s.id)} disabled={busy !== null}>
                        <X className="size-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </section>
            )}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Preview</h3>
              <div className="overflow-auto rounded-lg border bg-slate-50 p-3 dark:bg-slate-900" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
            </section>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
