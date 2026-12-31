"use client"

import { listEmails, emailName } from "@/lib/emails/service"
import { composeSubject, emailState, isOverdue, isWaiting, type EmailState } from "@/lib/emails/schedule"
import { createEmailHref, CUSTOM_WEEKLY, eventKey } from "@/lib/emails/event-details"
import { useEffect, useState, useMemo } from "react"
import Link from "next/link"

// Version check banner
console.log('🎄 CCISR Connect Dashboard Loading...')
console.log('📦 Version: 1.91.0')
console.log('✅ bodyHtml field extraction from database - FINAL FIX')
console.log('🐛 Rich HTML content will now load AND render')
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
  SheetClose,
} from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Users,
  Home,
  Cake,
  Clock,
  Mail,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Send,
  X,
  CalendarDays,
} from "lucide-react"
import { getIconComponent } from "@/components/ui/icon-picker"
import { createClient } from "@/lib/supabase/client"
import { fetchWithCsrf } from "@/lib/client-csrf"
import {
  type BirthdayEntry,
  type AnniversaryEntry,
  type TemplateStyleSettings,
} from "@/lib/email/card-builder"
import {
  buildEventForm,
  cardKind,
  cardPreview,
  cardSummary,
  draftForCard,
  eventForWeek,
  fallbackSubject,
  isEventKind,
  noDateText,
  pickHost,
  refreshFromDefaults,
  subjectVars,
  type CardForm,
} from "@/lib/dashboard/cards"
import { toast } from "sonner"
import {
  startOfWeek,
  endOfWeek,
  format,
  addDays,
  } from "date-fns"
import { getOccurrences } from "@/lib/recurrence"
import { weekStartFor, yearInWeek } from "@/lib/dashboard/week"
import { deliverOrFail } from "@/lib/emails/deliver"
import {
  DISPATCH_MATCHERS,
  buildEventTypeMappings,
  formatRelativeTime,
  getWeekDays,
  mapDispatchStatus,
} from "@/lib/dashboard-types"
import { templateRegistry } from "@/lib/template-registry"
import { resolveSignupAutoFill, type SignupFieldMap, type AutoFillResult } from "@/lib/signup/auto-fill"
import { getBreakStatus } from "@/lib/dashboard/break-utils"
import { batchResolveHostFamilies } from "@/lib/queries/batch-host-families"
import { batchLoadEventBreaks, isEventOnBreak } from "@/lib/queries/batch-event-breaks"

import {
  WeeklyCommunicationCard,
  type CommunicationStatus,
  type SmtpConfigOption,
} from "@/components/dashboard/weekly-communication-card"
import { logAudit } from "@/lib/audit"
import { sanitizeHtml } from "@/lib/sanitize-html"
import {
  parseBodyTemplate,
  FALLBACK_DEFAULTS,
  extractCommonFields,
  pickDefaultTemplates,
  draftOverrides,
  type CommonCardFields,
} from "@/lib/template-defaults"
import { interpolate } from "@/lib/interpolate"
import {
  BirthdayEditForm,
  AnniversaryEditForm,
  BibleStudyEditForm,
  WomensStudyEditForm,
  PrayerMeetingEditForm,
  BulletinEditForm,
  ShoeboxMinistryEditForm,
  type BirthdayFormData,
  type AnniversaryFormData,
  type BibleStudyFormData,
  type WomensStudyFormData,
  type PrayerMeetingFormData,
  type BulletinFormData,
  type ShoeboxMinistryFormData,
} from "@/components/dashboard/communication-edit-forms"

// ── Types ──────────────────────────────────────────────────────────────────

interface Stats {
  totalFamilies: number
  activeMembers: number
  upcomingBirthdays: number
  pendingDispatches: number
}

interface DispatchRecord {
  id: string
  subject: string
  body_html: string | null
  status: string
  scheduled_at: string | null
  sent_at: string | null
  created_at: string
  event_type_id: string | null
  template_type: string | null
  week_start: string | null
  mailing_list_id: string | null
  smtp_config_id: string | null
  additional_recipients: string | null
}

interface MailingListOption {
  id: string
  name: string
}

function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${ampm}`
}

function formatTimeRange(startTime: string | null, endTime: string | null): string {
  if (!startTime) return ""
  if (!endTime) return formatTime(startTime)

  const [startH, startM] = startTime.split(":").map(Number)
  const [endH, endM] = endTime.split(":").map(Number)

  const startAmPm = startH >= 12 ? "PM" : "AM"
  const endAmPm = endH >= 12 ? "PM" : "AM"

  const startHour12 = startH % 12 || 12
  const endHour12 = endH % 12 || 12

  const startFormatted = `${startHour12}:${String(startM).padStart(2, "0")}`
  const endFormatted = `${endHour12}:${String(endM).padStart(2, "0")}`

  if (startAmPm === endAmPm) {
    return `${startFormatted} - ${endFormatted} ${endAmPm}`
  }

  return `${startFormatted} ${startAmPm} - ${endFormatted} ${endAmPm}`
}

function formatInfoSectionsInline(sections: unknown): string {
  if (!sections || !Array.isArray(sections)) return ""

  const parts: string[] = []
  for (const section of sections) {
    if (!section || typeof section !== "object") continue
    const sec = section as { title?: string; entries?: Array<{ label?: string; name?: string }> }
    if (!sec.entries || !Array.isArray(sec.entries)) continue

    const entryTexts = sec.entries
      .filter((e) => e && (e.label || e.name))
      .map((e) => {
        if (e.label && e.name) return `${e.label}: ${e.name}`
        return e.name || e.label || ""
      })
      .filter(Boolean)

    if (entryTexts.length > 0) {
      const sectionText = sec.title ? `${sec.title} — ${entryTexts.join(", ")}` : entryTexts.join(", ")
      parts.push(sectionText)
    }
  }

  return parts.join(" • ")
}

// ── Template visibility ──────────────────────────────────────────────────

// Interface for loaded templates
interface LoadedTemplate {
  eventTypeId: string
  templateType: string
  label: string
  color: string
  icon: typeof Cake
  displayOrder: number
}

// StatCardConfig kept for potential future use
interface StatCardConfig {
  title: string
  value: number
  icon: typeof Home
  color: string
  bg: string
  href: string
}

const SHOEBOX = {
  dueDate: "Sunday, November 15th",
  onlineLink: "https://build-a-shoebox.samaritanspurse.org/view/3e945c78-8c3d-4d1d-99fc-62883ef061f1",
  pdfPath: "https://drive.google.com/file/d/1msETWeHPTpBlrgEBBn_d4hZ1OuhdFIAV/view?usp=sharing",
}

// ── Skeleton ──────────────────────────────────────────────────────────────

function CardSkeleton() {
  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-y-0 left-0 w-1 bg-muted" />
      <div className="space-y-3 p-4 pl-5">
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 rounded-lg" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="ml-auto h-5 w-16 rounded-full" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-64" />
          <Skeleton className="h-3.5 w-48" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-7 w-16 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-md" />
        </div>
      </div>
    </Card>
  )
}

// ── Main Component ────────────────────────────────────────────────────────

/** On small screens the editor opens below the cards, out of sight. */
function showCardEditor() {
  setTimeout(() => {
    const editor = document.getElementById("card-editor")
    if (editor && editor.getBoundingClientRect().top > window.innerHeight * 0.6) {
      editor.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, 50)
}

export default function DashboardPage() {
  // ---- Global state ----
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [weekLabel, setWeekLabel] = useState("")

  // ---- Dynamic template loading ----
  const [loadedTemplates, setLoadedTemplates] = useState<LoadedTemplate[]>([])

  // Generate BUILTIN_TEMPLATES dynamically from loaded templates
  const BUILTIN_TEMPLATES = useMemo(() => loadedTemplates, [loadedTemplates])

  const [savedSubjectTemplates, setSavedSubjectTemplates] = useState<Record<string, string>>({})
  const [savedTemplateData, setSavedTemplateData] = useState<Record<string, Record<string, unknown>>>({})
  const [etIdToNames, setEtIdToNames] = useState<Record<string, string>>({})
  const [etIdToIcons, setEtIdToIcons] = useState<Record<string, string>>({})
  const [etIdToTemplateType, setEtIdToTemplateType] = useState<Record<string, string>>({})
  const [templateStyles, setTemplateStyles] = useState<Record<string, TemplateStyleSettings>>({})

  // ---- Composed instance tracking (keyed by event_type.id) ----
  const [instanceIds, setInstanceIds] = useState<Record<string, string>>({})
  const [instanceWeeks, setInstanceWeeks] = useState<Record<string, string>>({})
  const [instanceUpdatedAt, setInstanceUpdatedAt] = useState<Record<string, string>>({})
  const [savingInstance, setSavingInstance] = useState<string | null>(null)

  // ---- Signup auto-fill tracking (keyed by event_type.id) ----
  const [signupAutoFills, setSignupAutoFills] = useState<Record<string, AutoFillResult>>({})
  const [inactiveNotes, setInactiveNotes] = useState<Record<string, string>>({})

  // ---- Dispatches (keyed by event_type.id) ----
  const [dispatches, setDispatches] = useState<Record<string, DispatchRecord | null>>({})

  // ---- One form per card, keyed by event_type.id ----
  const [forms, setForms] = useState<Record<string, CardForm>>({})
  // Which event type each kind's template was saved for
  const [templateOwners, setTemplateOwners] = useState<Record<string, string>>({})

  function setForm<F extends CardForm>(eventTypeId: string, next: F | ((prev: F) => F)) {
    setForms((all) => ({
      ...all,
      [eventTypeId]: typeof next === "function" ? next(all[eventTypeId] as F) : next,
    }))
  }

  const [dbBdayEntries, setDbBdayEntries] = useState<BirthdayEntry[]>([])
  const [dbAnniEntries, setDbAnniEntries] = useState<AnniversaryEntry[]>([])
  const [dbBulletinEvents, setDbBulletinEvents] = useState<{ title: string; details: string }[]>([])

  // ---- Events this week that have no weekly card ----
  interface HappeningEvent {
    eventId: string
    title: string
    isoDate: string
    date: string
    time: string
    /** Uses the user's own template as its weekly email. */
    weekly: boolean
    email?: { id: string; state: EmailState }
  }
  const [happening, setHappening] = useState<HappeningEvent[]>([])

  // ---- One-off emails with a send still to come ----
  const [upcomingEmails, setUpcomingEmails] = useState<{ id: string; name: string; nextSend: string }[]>([])

  // ---- Saved form snapshots for cancel/revert (keyed by event_type.id) ----
  const [savedSnapshots, setSavedSnapshots] = useState<Record<string, CardForm>>({})

  // ---- Subject overrides (keyed by event_type.id) ----
  const [subjectOverrides, setSubjectOverrides] = useState<Record<string, string>>({})
  const [subjectPrefixes, setSubjectPrefixes] = useState<Record<string, string>>({})

  // ---- Mailing list + SMTP state (per-card, keyed by event_type.id) ----
  const [mailingLists, setMailingLists] = useState<MailingListOption[]>([])
  const [smtpConfigs, setSmtpConfigs] = useState<SmtpConfigOption[]>([])
  const [commOptions, setCommOptions] = useState<
    Record<string, { mailingListId: string; smtpConfigId: string; additionalRecipients: string }>
  >({})

  // ---- Dispatch counts per event type ----
  const [dispatchCounts, setDispatchCounts] = useState<Record<string, number>>({})

  // ---- Number of events per card ----
  const [eventCounts, setEventCounts] = useState<Record<string, number>>({})

  const [sendingType, setSendingType] = useState<string | null>(null)
  const [sendConfirm, setSendConfirm] = useState<{
    open: boolean
    eventTypeId: string | null
    subject: string
    recipientCount: number
    listName: string
    isReminder: boolean
  }>({ open: false, eventTypeId: null, subject: "", recipientCount: 0, listName: "", isReminder: false })

  // ---- Sent email preview ----
  const [sentEmailPreview, setSentEmailPreview] = useState<{
    subject: string
    html: string
    sentAt?: string
    mailingListName?: string
    recipientCount?: number
    smtpFrom?: string
    additionalRecipients?: string
  } | null>(null)

  // ---- Selected card (unified: CommType for built-in, "custom:<id>" for custom) ----
  const [activeCardKey, setActiveCardKey] = useState<string>("bulletin")
  const [cardParamApplied, setCardParamApplied] = useState(false)

  useEffect(() => {
    if (cardParamApplied) return
    const params = new URLSearchParams(window.location.search)
    const cardParam = params.get("card")
    // Accept any card parameter (could be event_type.id or template type for backward compat)
    if (cardParam) {
      setActiveCardKey(cardParam)
    }
    setCardParamApplied(true)
  }, [cardParamApplied])

  // ---- Week offset for future scheduling (0 = this week, 1 = next week, etc.) ----
  const [weekOffset, setWeekOffset] = useState(0)

  // ---- Data fetch ----
  useEffect(() => {
    fetchAll()
  }, [weekOffset])

  async function fetchAll() {
    setLoading(true)
    setError(null)

    try {
      const supabase = createClient()
      const today = new Date()
      const baseDate = addDays(today, weekOffset * 7)

      // Single calendar week: Sun–Sat — all cards use this same range
      const wkSun = startOfWeek(baseDate, { weekStartsOn: 0 })
      const wkSat = endOfWeek(baseDate, { weekStartsOn: 0 })
      const wl = `${format(wkSun, "MMM d")} – ${format(wkSat, "MMM d")}`
      setWeekLabel(wl)

      const weekDays = getWeekDays(wkSun, wkSat)
      const weekMonths = [...new Set(weekDays.map((d) => d.month))]
      const weekSet = new Set(weekDays.map((d) => `${d.month}-${d.day}`))

      // Next 7 days from today for stat card
      const next7End = addDays(today, 6)
      const next7Days = getWeekDays(today, next7End)
      const next7Months = [...new Set(next7Days.map((d) => d.month))]
      const next7Set = new Set(next7Days.map((d) => `${d.month}-${d.day}`))

      // Week range for dispatch query
      const wkSunISO = format(wkSun, "yyyy-MM-dd")
      const wkSatISO = format(wkSat, "yyyy-MM-dd")

      // Run all queries in parallel
      const [
        familiesRes,
        membersRes,
        dispatchCountRes,
        birthdayCountRes,
        weekBirthdaysRes,
        weekAnniversariesRes,
        activeEventsRes,
        weekInstancesRes,
        weekDispatchesRes,
        mailingListsRes,
        smtpConfigsRes,
        templateDefaultsRes,
        eventTypesRes,
        composedInstancesRes,
      ] = await Promise.all([
        // Stats
        supabase
          .from("families")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true),
        supabase
          .from("members")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true),
        supabase
          .from("dispatch_queue")
          .select("id", { count: "exact", head: true })
          .in("status", ["pending", "previewed", "approved"]),

        // Birthday count (next 7 days) — exclude inactive families
        supabase
          .from("members")
          .select("birth_month, birth_day, family:families!family_id(is_active)")
          .eq("is_active", true)
          .not("birth_month", "is", null)
          .not("birth_day", "is", null)
          .in("birth_month", next7Months)
          .returns<{ birth_month: number; birth_day: number; family: { is_active: boolean } | null }[]>(),

        // Birthdays for current + bulletin weeks (include inactive for dimmed display)
        supabase
          .from("members")
          .select("id, full_name, birth_month, birth_day, is_active, family:families!family_id(is_active)")
          .not("birth_month", "is", null)
          .not("birth_day", "is", null)
          .in("birth_month", weekMonths)
          .returns<
            {
              id: string
              full_name: string
              birth_month: number
              birth_day: number
              is_active: boolean
              family: { is_active: boolean } | null
            }[]
          >(),

        // Anniversaries for current + bulletin weeks (include family active status)
        supabase
          .from("wedding_anniversaries")
          .select(
            "id, anniversary_month, anniversary_day, anniversary_year, family:families!family_id(is_active), husband:members!husband_member_id(full_name, is_active), wife:members!wife_member_id(full_name, is_active)"
          )
          .in("anniversary_month", weekMonths)
          .returns<
            {
              id: string
              anniversary_month: number
              anniversary_day: number
              anniversary_year: number | null
              family: { is_active: boolean } | null
              husband: { full_name: string; is_active: boolean } | null
              wife: { full_name: string; is_active: boolean } | null
            }[]
          >(),

        // Active events (for recurrence rules + host family + bulletin details)
        supabase
          .from("events")
          .select("*")
          .eq("is_active", true)
          .returns<{ id: string; title: string; event_type_id: string; recurrence_rule: string | null; default_time: string | null; default_end_time?: string | null; host_family_id?: string | null; host_until?: string | null; start_date?: string | null; end_date?: string | null; is_active: boolean; description?: string | null; zoom_link?: string | null; show_break_in_bulletin?: boolean; promote_from?: string | null }[]>(),

        // Event instances for current week (including cancelled — needed for break/cancel detection)
        supabase
          .from("event_instances")
          .select("id, event_id, instance_date, instance_time, instance_end_time, instance_subject, instance_subject_prefix, location_override, notes, host_family_id, status")
          .gte("instance_date", wkSunISO)
          .lte("instance_date", wkSatISO)
          .returns<{
            id: string
            event_id: string
            instance_date: string
            instance_time: string | null
            instance_end_time: string | null
            instance_subject: string | null
            instance_subject_prefix: string | null
            location_override: string | null
            notes: string | null
            host_family_id: string | null
            status: string
          }[]>(),

        // This week dispatches (for card status — matched by target week)
        supabase
          .from("dispatch_queue")
          .select("id, subject, body_html, status, scheduled_at, sent_at, created_at, event_type_id, template_type, week_start, mailing_list_id, smtp_config_id, additional_recipients")
          .not("status", "eq", "cancelled")
          .or(`week_start.eq.${wkSunISO},and(week_start.is.null,created_at.gte.${wkSunISO},created_at.lte.${wkSatISO}T23:59:59)`)
          .order("created_at", { ascending: false })
          .returns<DispatchRecord[]>(),

        // Mailing lists
        supabase
          .from("mailing_lists")
          .select("id, name")
          .order("name")
          .returns<MailingListOption[]>(),

        // SMTP configs
        supabase
          .from("smtp_configs")
          .select("id, name, from_email")
          .eq("is_active", true)
          .order("name")
          .returns<SmtpConfigOption[]>(),

        // Saved template defaults (no FK join — resolve event type name in JS)
        supabase
          .from("email_templates")
          .select("id, event_type_id, subject_template, body_template, style_settings, updated_at")
          .eq("is_default", true)
          .returns<{ id: string; event_type_id: string; subject_template: string; body_template: string; style_settings: Record<string, unknown> | null; updated_at: string | null }[]>(),

        // Event type id-to-name map (+ template link, color, icon, signup link, bulletin detail template, comm_type, info sections, visibility)
        supabase
          .from("event_types")
          .select("id, name, icon, default_template_id, color_scheme, linked_signup_form_id, signup_field_map, bulletin_detail_template, comm_type, info_sections, show_info_in_bulletin, show_in_dashboard, display_order, icon_name, card_color, is_active")
          .returns<{ id: string; name: string; icon: string | null; default_template_id: string | null; color_scheme: { primary: string } | null; linked_signup_form_id: string | null; signup_field_map: import("@/lib/signup/auto-fill").SignupFieldMap | null; bulletin_detail_template: string | null; comm_type: string | null; info_sections: unknown; show_info_in_bulletin: boolean; show_in_dashboard: boolean | null; display_order: number | null; icon_name: string | null; card_color: string | null; is_active: boolean }[]>(),

        // Composed instances: match current week, bulletin week, or recurring
        supabase
          .from("composed_instances")
          .select("id, event_type_id, template_type, form_data, subject, subject_prefix, mailing_list_id, smtp_config_id, additional_recipients, week_start, is_recurring, recur_until, updated_at")
          .eq("is_active", true)
          .not("template_type", "like", "email:%")
          .or(`week_start.eq.${wkSunISO},and(is_recurring.eq.true,week_start.lte.${wkSunISO})`)
          .returns<{ id: string; event_type_id: string | null; template_type: string; form_data: Record<string, unknown>; subject: string; subject_prefix: string | null; mailing_list_id: string | null; smtp_config_id: string | null; additional_recipients: string | null; week_start: string | null; is_recurring: boolean; recur_until: string | null; updated_at: string }[]>(),
      ])

      // Check errors
      if (familiesRes.error) throw familiesRes.error
      if (membersRes.error) throw membersRes.error
      if (dispatchCountRes.error) throw dispatchCountRes.error
      if (birthdayCountRes.error) throw birthdayCountRes.error
      if (weekBirthdaysRes.error) throw weekBirthdaysRes.error
      if (weekAnniversariesRes.error) throw weekAnniversariesRes.error
      if (activeEventsRes.error) throw activeEventsRes.error
      if (weekInstancesRes.error) throw weekInstancesRes.error
      if (weekDispatchesRes.error) throw weekDispatchesRes.error
      if (mailingListsRes.error) throw mailingListsRes.error
      if (smtpConfigsRes.error) throw smtpConfigsRes.error

      // ---- Parse saved template defaults (no FK join, resolve in JS) ----
      const etSignupLinks: Record<string, { formId: string; fieldMap: SignupFieldMap }> = {}
      const etBulletinTemplates: Record<string, string> = {}

      // Build DB-driven event type mappings
      const { etIdToTemplateType: mappedEtIdToTemplateType, etIdToName: mappedEtIdToName } = buildEventTypeMappings(eventTypesRes.data ?? [])
      setEtIdToTemplateType(mappedEtIdToTemplateType)
      setEtIdToNames(mappedEtIdToName)

      // Build icon overrides from DB (keyed by event_type.id)
      const iconOverrides: Record<string, string> = {}
      for (const et of (eventTypesRes.data ?? [])) {
        if (et.icon) iconOverrides[et.id] = et.icon
      }
      setEtIdToIcons(iconOverrides)

      // Build loaded templates list from database + registry
      // Each event_type with show_in_dashboard=true gets its own card
      type EventTypeRow = NonNullable<typeof eventTypesRes.data>[0]
      const visibleTemplates: LoadedTemplate[] = []

      for (const et of (eventTypesRes.data ?? [])) {
        if (et.show_in_dashboard === false || et.is_active === false) continue

        const templateType = mappedEtIdToTemplateType[et.id]
        if (!templateType) continue

        const templateConfig = templateRegistry.get(templateType)
        if (!templateConfig) continue

        visibleTemplates.push({
          eventTypeId: et.id,
          templateType,
          label: et.name,
          color: et.card_color || templateConfig.color,
          icon: templateConfig.icon,
          displayOrder: et.display_order ?? 999,
        })
      }

      // Sort by display order and set loaded templates
      visibleTemplates.sort((a, b) => a.displayOrder - b.displayOrder)
      setLoadedTemplates(visibleTemplates)

      const etInfoSections: Record<string, { sections: unknown; showInBulletin: boolean }> = {}
      if (eventTypesRes.data) {
        for (const et of eventTypesRes.data) {
          if (et.linked_signup_form_id && et.signup_field_map) {
            etSignupLinks[et.id] = { formId: et.linked_signup_form_id, fieldMap: et.signup_field_map }
          }
          if (et.bulletin_detail_template) {
            etBulletinTemplates[et.id] = et.bulletin_detail_template
          }
          if (et.info_sections && et.show_info_in_bulletin) {
            etInfoSections[et.id] = { sections: et.info_sections, showInBulletin: et.show_info_in_bulletin }
          }
        }
      }

      // Use the last template per event type (in case of duplicates)
      const savedDefaults: Record<string, { subject: string; data: Record<string, unknown> }> = {}
      const loadedStyles: Record<string, TemplateStyleSettings> = {}
      const owners: Record<string, string> = {}
      if (templateDefaultsRes.data) {
        const oldestFirst = pickDefaultTemplates(templateDefaultsRes.data)
          .sort((a, b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""))
        for (const t of oldestFirst) {
          const templateType = mappedEtIdToTemplateType[t.event_type_id]
          if (!templateType) continue
          const parsed = parseBodyTemplate(templateType, t.body_template)
          if (parsed) {
            owners[templateType] = t.event_type_id
            savedDefaults[templateType] = {
              subject: t.subject_template,
              data: parsed.data as Record<string, unknown>,
            }
          }
          if (t.style_settings) loadedStyles[templateType] = t.style_settings as TemplateStyleSettings
        }
      }
      setTemplateStyles(loadedStyles)
      setTemplateOwners(owners)

      setSavedSubjectTemplates(
        Object.fromEntries(Object.entries(savedDefaults).map(([k, v]) => [k, v.subject]))
      )
      setSavedTemplateData(
        Object.fromEntries(Object.entries(savedDefaults).map(([k, v]) => [k, v.data]))
      )

      // Build composed instances map (event_type_id → data)
      type CIRow = (typeof composedInstancesRes.data extends (infer U)[] | null ? U : never)
      const composedMap: Record<string, CIRow> = {}
      // Old drafts that name no event type, by template_type
      const composedMapByTemplateType: Record<string, CIRow> = {}

      if (composedInstancesRes.data) {
        for (const ci of composedInstancesRes.data) {
          if (ci.is_recurring && ci.recur_until && ci.recur_until < wkSunISO) continue

          // Helper: determine which instance to keep based on rank
          const shouldReplaceInstance = (newInst: CIRow, existingInst: CIRow): boolean => {
            const rank = (c: CIRow) => c.week_start === wkSunISO ? 2 : c.is_recurring ? 1 : 0
            const newRank = rank(newInst)
            const existingRank = rank(existingInst)
            if (newRank > existingRank) return true
            if (newRank === existingRank && newInst.updated_at > existingInst.updated_at) return true
            return false
          }

          // Map by event_type_id (primary key for multi-location architecture)
          if (ci.event_type_id) {
            const existing = composedMap[ci.event_type_id]
            if (!existing || shouldReplaceInstance(ci, existing)) {
              composedMap[ci.event_type_id] = ci
            }
          }

          if (!ci.event_type_id) {
            const existingByType = composedMapByTemplateType[ci.template_type]
            if (!existingByType || shouldReplaceInstance(ci, existingByType)) {
              composedMapByTemplateType[ci.template_type] = ci
            }
          }
        }
      }

      const draftFor = (card: LoadedTemplate) => draftForCard(card, visibleTemplates, composedMap, composedMapByTemplateType)

      // Track composed instance IDs, week_start, and updated_at for save/delete (keyed by event_type.id)
      const resolvedInstanceIds: Record<string, string> = {}
      const resolvedInstanceWeeks: Record<string, string> = {}
      const resolvedInstanceUpdatedAt: Record<string, string> = {}

      // For each visible template (event_type), check if there's a composed instance
      for (const tmpl of visibleTemplates) {
        const eventTypeId = tmpl.eventTypeId

        const draft = draftFor(tmpl)
        if (draft) {
          resolvedInstanceIds[eventTypeId] = draft.id
          if (draft.week_start) resolvedInstanceWeeks[eventTypeId] = draft.week_start
          if (draft.updated_at) resolvedInstanceUpdatedAt[eventTypeId] = draft.updated_at
        }
      }

      setInstanceIds(resolvedInstanceIds)
      setInstanceWeeks(resolvedInstanceWeeks)
      setInstanceUpdatedAt(resolvedInstanceUpdatedAt)

      // ---- Stats ----
      const upcomingBirthdayCount = (birthdayCountRes.data ?? []).filter((m) =>
        next7Set.has(`${m.birth_month}-${m.birth_day}`) && m.family?.is_active !== false
      ).length

      setStats({
        totalFamilies: familiesRes.count ?? 0,
        activeMembers: membersRes.count ?? 0,
        upcomingBirthdays: upcomingBirthdayCount,
        pendingDispatches: dispatchCountRes.count ?? 0,
      })

      // ---- Process birthdays (active first, inactive dimmed) ----
      // A member is considered inactive if they or their family is inactive
      const isActiveMember = (m: { is_active: boolean; family: { is_active: boolean } | null }) =>
        m.is_active && m.family?.is_active !== false

      const bdays = (weekBirthdaysRes.data ?? [])
        .filter((m) => weekSet.has(`${m.birth_month}-${m.birth_day}`))
        .sort((a, b) => {
          const aActive = isActiveMember(a)
          const bActive = isActiveMember(b)
          if (aActive !== bActive) return aActive ? -1 : 1
          return a.birth_month !== b.birth_month
            ? a.birth_month - b.birth_month
            : a.birth_day - b.birth_day
        })

      const bdayEntries: BirthdayEntry[] = bdays
        .filter(isActiveMember)
        .map((m) => ({
          name: m.full_name,
          date: `${m.birth_month}/${m.birth_day}`,
        }))
      setDbBdayEntries(bdayEntries)

      const inactiveBdays = bdays
        .filter((m) => !isActiveMember(m))
        .map((m) => `${m.full_name} (${m.birth_month}/${m.birth_day})`)

      // ---- Process anniversaries (skip inactive families) ----
      const annis = (weekAnniversariesRes.data ?? [])
        .filter((a) =>
          weekSet.has(`${a.anniversary_month}-${a.anniversary_day}`)
        )
        .sort((a, b) =>
          a.anniversary_month !== b.anniversary_month
            ? a.anniversary_month - b.anniversary_month
            : a.anniversary_day - b.anniversary_day
        )

      const activeAnnis = annis.filter(
        (a) => a.family?.is_active !== false && a.husband?.is_active !== false
      )
      const inactiveAnnis = annis.filter(
        (a) => a.family?.is_active === false || a.husband?.is_active === false
      )

      const anniEntries: AnniversaryEntry[] = activeAnnis.map((a) => ({
        husbandName: a.husband?.full_name?.split(" ")[0] ?? "?",
        wifeName: a.wife?.full_name?.split(" ")[0] ?? "?",
        date: `${a.anniversary_month}/${a.anniversary_day}`,
        years: a.anniversary_year
          ? yearInWeek(wkSun, a.anniversary_month, a.anniversary_day) - a.anniversary_year
          : undefined,
      }))
      setDbAnniEntries(anniEntries)

      // Who was left out, shown on the card only (never in the email)
      setInactiveNotes({
        ...(inactiveBdays.length > 0
          ? { birthday: `Not included (inactive): ${inactiveBdays.join(", ")}` }
          : {}),
        ...(inactiveAnnis.length > 0
          ? { anniversary: `${inactiveAnnis.length} inactive family anniversar${inactiveAnnis.length > 1 ? "ies" : "y"} not shown` }
          : {}),
      })

      // ---- Recurrence-based event processing ----
      // Build event type name map for matching events to comm types
      const activeEvents = activeEventsRes.data ?? []
      const weekInstances = weekInstancesRes.data ?? []

      // Helper: find event instance for a specific event on a specific date
      const findInstance = (eventId: string, dateStr: string) =>
        weekInstances.find((i) => i.event_id === eventId && i.instance_date === dateStr)

      // ---- BATCH QUERY OPTIMIZATION: Collect all host family IDs upfront ----
      const hostFamilyIds = new Set<string>()
      for (const inst of weekInstances) {
        if (inst.host_family_id) hostFamilyIds.add(inst.host_family_id)
      }
      for (const evt of activeEvents) {
        const evtAny = evt as typeof evt & { host_family_id?: string | null; host_until?: string | null }
        if (evtAny.host_family_id) {
          const expired = evtAny.host_until ? new Date(evtAny.host_until + "T23:59:59") < new Date() : false
          if (!expired) hostFamilyIds.add(evtAny.host_family_id)
        }
      }

      // Batch-resolve all host families in a single round-trip (eliminates N+1 pattern)
      const hostFamiliesMap = await batchResolveHostFamilies([...hostFamilyIds], supabase)

      // ---- BATCH QUERY OPTIMIZATION: Load all event breaks upfront ----
      const eventIds = activeEvents.map(e => e.id)
      const breaksMap = await batchLoadEventBreaks(eventIds, wkSunISO, wkSatISO, supabase)

      // Helper: get host family info from batched data
      function getHostFamilyInfo(hostFamilyId: string | null) {
        if (!hostFamilyId) return { hostName: "TBD", address: "TBD", city: "", phone: "" }
        return hostFamiliesMap.get(hostFamilyId) ?? { hostName: "TBD", address: "TBD", city: "", phone: "" }
      }

      // ---- Signup auto-fill accumulator (keyed by event_type.id) ----
      const autoFills: Record<string, AutoFillResult> = {}

      // ---- Build bulletin events from ALL active calendar events for the week ----
      const bulletinAutoEvents: { title: string; details: string }[] = []
      const bulletinSkipTypes = new Set(["birthday", "anniversary", "bulletin"])

      // Helper: build bulletin details from template or fallback to date+time
      function buildBulletinDetails(evt: typeof activeEvents[0], occ: Date, inst: typeof weekInstances[0] | undefined): string {
        const time = inst?.instance_time ?? evt.default_time
        const evtAny = evt as typeof evt & { description?: string | null; zoom_link?: string | null; default_end_time?: string | null }
        const endTime = inst?.instance_end_time ?? evtAny.default_end_time
        const timeStr = formatTimeRange(time, endTime ?? null)
        const dateStr = format(occ, "EEEE, MMM d")
        const tmpl = etBulletinTemplates[evt.event_type_id]

        // Build base date/time string
        let baseDetails = timeStr ? `${dateStr} at ${timeStr}` : dateStr

        // Add instance notes or event description if available
        const additionalInfo = inst?.notes?.trim() || evtAny.description?.trim()
        if (additionalInfo) {
          baseDetails += ` — ${additionalInfo}`
        }

        // Add info sections if enabled for this event type (instance overrides event type)
        const etInfo = etInfoSections[evt.event_type_id]
        if (etInfo && etInfo.showInBulletin) {
          const instAny = inst as typeof inst & { info_sections?: unknown }
          const sectionsToShow = instAny?.info_sections ?? etInfo.sections
          const infoText = formatInfoSectionsInline(sectionsToShow)
          if (infoText) {
            baseDetails += ` • ${infoText}`
          }
        }

        if (!tmpl) return baseDetails

        const vars: Record<string, string> = {
          date: dateStr,
          time: timeStr ?? "",
          topic: evtAny.description ?? "",
          location: inst?.location_override ?? "",
          zoom: evtAny.zoom_link ?? "",
          host: "",
          notes: inst?.notes ?? "",
        }
        const rendered = tmpl.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "").replace(/\s{2,}/g, " ").trim()
        return rendered || baseDetails
      }

      for (const evt of activeEvents) {
        const etTemplateType = mappedEtIdToTemplateType[evt.event_type_id] ?? ""
        if (bulletinSkipTypes.has(etTemplateType)) continue
        if (evt.recurrence_rule) {
          // Recurring events — resolve occurrences for the week
          const occs = getOccurrences(evt.recurrence_rule, wkSun, wkSat)
          for (const occ of occs) {
            const inst = weekInstances.find((wi) => wi.event_id === evt.id && wi.instance_date === format(occ, "yyyy-MM-dd"))
            if (inst?.status === "cancelled") continue
            const occDateStr = format(occ, "yyyy-MM-dd")
            // Check if event has a break for this date (use batched data)
            const breakStatus = isEventOnBreak(evt.id, occDateStr, breaksMap)
            if (breakStatus.isOnBreak) {
              if (evt.show_break_in_bulletin !== false) {
                const breakMsg = breakStatus.message || "On scheduled break"
                bulletinAutoEvents.push({
                  title: evt.title,
                  details: breakMsg,
                })
              }
              continue
            }
            // One bulletin entry per event occurrence
            bulletinAutoEvents.push({
              title: evt.title,
              details: buildBulletinDetails(evt, occ, inst),
            })
          }
        } else {
          // One-time / date-range events — check if they overlap this week
          const evtStart = evt.start_date ? new Date(evt.start_date + "T00:00:00") : null
          const evtEnd = evt.end_date ? new Date(evt.end_date + "T00:00:00") : evtStart
          const inst = weekInstances.find((wi) => wi.event_id === evt.id)

          const overlapsWeek = inst
            || (evtStart && evtEnd && evtStart <= wkSat && evtEnd >= wkSun)
            || (evtStart && !evtEnd && evtStart >= wkSun && evtStart <= wkSat)

          if (overlapsWeek) {
            // Check break for the event date (use batched data)
            const checkDate = inst?.instance_date ?? (evtStart ? format(evtStart, "yyyy-MM-dd") : "")
            if (checkDate) {
              const breakStatus = isEventOnBreak(evt.id, checkDate, breaksMap)
              if (breakStatus.isOnBreak) {
                if (evt.show_break_in_bulletin !== false) {
                  const breakMsg = breakStatus.message || "On scheduled break"
                  bulletinAutoEvents.push({ title: evt.title, details: breakMsg })
                }
                continue
              }
            }

            let details: string
            if (evtStart && evtEnd && evtStart.getTime() !== evtEnd.getTime()) {
              // Multi-day event — show date range
              const startMonth = evtStart.getMonth() + 1
              const endMonth = evtEnd.getMonth() + 1
              const startDay = evtStart.getDate()
              const endDay = evtEnd.getDate()
              const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

              let dateRangeStr: string
              if (startMonth === endMonth) {
                // Same month: "Aug 14-16"
                dateRangeStr = `${MONTHS[startMonth]} ${startDay}-${endDay}`
              } else {
                // Different months: "Aug 30 - Sep 2"
                dateRangeStr = `${MONTHS[startMonth]} ${startDay} - ${MONTHS[endMonth]} ${endDay}`
              }

              // For multi-day events, check all instances to determine time display
              const evtStartISO = format(evtStart, "yyyy-MM-dd")
              const evtEndISO = format(evtEnd, "yyyy-MM-dd")
              const eventInstances = weekInstances.filter(
                (i) => i.event_id === evt.id && i.instance_date >= evtStartISO && i.instance_date <= evtEndISO
              )
              let timeStr: string | null = null
              if (eventInstances.length > 0) {
                const times = eventInstances.map((i) => i.instance_time ?? evt.default_time).filter(Boolean) as string[]
                const uniqueTimes = [...new Set(times)]
                if (uniqueTimes.length === 1) {
                  // All days have the same time
                  timeStr = formatTime(uniqueTimes[0])
                } else if (uniqueTimes.length > 1) {
                  // Different times - show the earliest start time
                  timeStr = formatTime(uniqueTimes.sort()[0])
                }
              } else if (evt.default_time) {
                timeStr = formatTime(evt.default_time)
              }

              details = timeStr ? `${dateRangeStr} at ${timeStr}` : dateRangeStr
            } else {
              const displayDate = inst ? new Date(inst.instance_date + "T00:00:00") : evtStart!
              const dayName = format(displayDate, "EEEE")
              const shortDate = format(displayDate, "MMM d")
              const evtAny2 = evt as typeof evt & { default_end_time?: string | null }
              const timeStr = formatTimeRange(
                inst?.instance_time ?? evt.default_time,
                inst?.instance_end_time ?? evtAny2.default_end_time ?? null
              )
              details = timeStr
                ? `${dayName}, ${shortDate} at ${timeStr}`
                : `${dayName}, ${shortDate}`
            }

            // Add instance notes or event description if available
            const evtAny = evt as typeof evt & { description?: string | null }
            const additionalInfo = inst?.notes?.trim() || evtAny.description?.trim()
            if (additionalInfo) {
              details += ` — ${additionalInfo}`
            }

            // Add info sections if enabled for this event type
            const etInfo = etInfoSections[evt.event_type_id]
            if (etInfo && etInfo.showInBulletin) {
              const instAny = inst as typeof inst & { info_sections?: unknown }
              const sectionsToShow = instAny?.info_sections ?? etInfo.sections
              const infoText = formatInfoSectionsInline(sectionsToShow)
              if (infoText) {
                details += ` • ${infoText}`
              }
            }

            bulletinAutoEvents.push({ title: evt.title, details })
          }
        }
      }

      // Also fetch manual bulletin_items from DB
      const { data: manualItems } = await supabase
        .from("bulletin_items")
        .select("title, details")
        .eq("is_active", true)
        .or(`is_recurring.eq.true,week_start.eq.${format(wkSun, "yyyy-MM-dd")}`)
        .order("sort_order")
        .returns<{ title: string; details: string | null }[]>()

      const manualBulletinItems = (manualItems ?? []).map((item) => ({
        title: item.title,
        details: item.details ?? "",
      }))

      setDbBulletinEvents([...bulletinAutoEvents, ...manualBulletinItems])

      // Live events always come from DB (current state), not from stale drafts
      const liveEvents = [...bulletinAutoEvents, ...manualBulletinItems]
      // Auto-populate upcoming events from events with promote_from set
      const promotedEvents = activeEvents.filter(
        (e) => e.promote_from && e.promote_from <= wkSatISO
      )
      let autoUpcoming: { title: string; details: string }[] = []
      if (promotedEvents.length > 0) {
        const promotedIds = promotedEvents.map((e) => e.id)
        const { data: futureInst } = await supabase
          .from("event_instances")
          .select("event_id, instance_date, instance_time, instance_end_time, status, notes")
          .in("event_id", promotedIds)
          .gt("instance_date", wkSatISO)
          .neq("status", "cancelled")
          .order("instance_date")
          .returns<{ event_id: string; instance_date: string; instance_time: string | null; instance_end_time: string | null; status: string; notes: string | null }[]>()
        const seen = new Set<string>()
        for (const inst of futureInst ?? []) {
          if (seen.has(inst.event_id)) continue
          seen.add(inst.event_id)
          const evt = promotedEvents.find((e) => e.id === inst.event_id)
          if (!evt) continue

          // Handle multi-day events
          const evtStart = evt.start_date ? new Date(evt.start_date + "T00:00:00") : new Date(inst.instance_date + "T00:00:00")
          const evtEnd = evt.end_date ? new Date(evt.end_date + "T00:00:00") : evtStart
          const isMultiDay = evtStart.getTime() !== evtEnd.getTime()

          let dateStr: string
          let timeStr: string | null = null
          if (isMultiDay) {
            // Format as "Aug 14-16" or "Aug 30 - Sep 2"
            const startMonth = evtStart.getMonth() + 1
            const endMonth = evtEnd.getMonth() + 1
            const startDay = evtStart.getDate()
            const endDay = evtEnd.getDate()
            const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

            if (startMonth === endMonth) {
              dateStr = `${MONTHS[startMonth]} ${startDay}-${endDay}`
            } else {
              dateStr = `${MONTHS[startMonth]} ${startDay} - ${MONTHS[endMonth]} ${endDay}`
            }

            // For multi-day events, check all instances to determine time display
            const evtStartISO = format(evtStart, "yyyy-MM-dd")
            const evtEndISO = format(evtEnd, "yyyy-MM-dd")
            const allInstances = (futureInst ?? []).filter(
              (i) => i.event_id === evt.id && i.instance_date >= evtStartISO && i.instance_date <= evtEndISO
            )
            if (allInstances.length > 0) {
              const times = allInstances.map((i) => i.instance_time ?? evt.default_time).filter(Boolean) as string[]
              const uniqueTimes = [...new Set(times)]
              if (uniqueTimes.length === 1) {
                // All days have the same time
                timeStr = formatTime(uniqueTimes[0])
              } else if (uniqueTimes.length > 1) {
                // Different times - show the earliest start time
                timeStr = formatTime(uniqueTimes.sort()[0])
              }
            } else if (evt.default_time) {
              timeStr = formatTime(evt.default_time)
            }
          } else {
            dateStr = format(new Date(inst.instance_date + "T00:00:00"), "MMM d")
            const evtAny3 = evt as typeof evt & { default_end_time?: string | null }
            timeStr = formatTimeRange(
              inst.instance_time ?? evt.default_time,
              inst.instance_end_time ?? evtAny3.default_end_time ?? null
            )
          }

          let details = timeStr ? `${dateStr} at ${timeStr}` : dateStr

          // Add instance notes or event description if available
          const evtAny = evt as typeof evt & { description?: string | null }
          const additionalInfo = inst.notes?.trim() || evtAny.description?.trim()
          if (additionalInfo) {
            details += ` — ${additionalInfo}`
          }

          autoUpcoming.push({ title: evt.title, details })
        }
      }


      // ---- Build each card from its own event type, events and draft ----
      const nextForms: Record<string, CardForm> = {}
      const nextEventCounts: Record<string, number> = {}

      for (const card of visibleTemplates) {
        const id = card.eventTypeId
        const kind = cardKind(card.templateType)
        const draft = draftFor(card)?.form_data
        const design = savedDefaults[card.templateType]?.data ?? FALLBACK_DEFAULTS[card.templateType]?.data ?? {}
        // What the card shows: the design, with this week's changes over it
        const merged = { ...design, ...(draft ?? {}) } as CommonCardFields & Record<string, unknown>
        const signupLink = etSignupLinks[id]
        const ownEvents = activeEvents.filter((e) => e.event_type_id === id)
        nextEventCounts[id] = ownEvents.length

        if (isEventKind(kind)) {
          const { event, date: rawDate } = eventForWeek(ownEvents, wkSun, wkSat)
          const inst = rawDate && event ? findInstance(event.id, format(rawDate, "yyyy-MM-dd")) : undefined
          const date = inst?.status === "cancelled" ? null : rawDate

          let offMessage: string | null = inst?.status === "cancelled" ? noDateText(kind) : null
          if (!offMessage && event) {
            const breakStatus = await getBreakStatus(event.id, rawDate ?? wkSun, event.recurrence_rule, supabase)
            if (breakStatus.isOnBreak) offMessage = breakStatus.displayMessage || noDateText(kind)
          }

          let signup: AutoFillResult | null = null
          if (signupLink && date) {
            const result = await resolveSignupAutoFill(signupLink.formId, signupLink.fieldMap, date)
            if (result.source === "signup") signup = result
          }
          if (signup && !inst?.host_family_id) autoFills[id] = signup

          const ownsTemplate = !owners[card.templateType] || owners[card.templateType] === id
          const hostExpired = event?.host_until ? new Date(event.host_until + "T23:59:59") < new Date() : false
          const host = pickHost({
            instance: inst?.host_family_id ? getHostFamilyInfo(inst.host_family_id) : null,
            signup: signup && {
              hostName: signup.hostName ?? "TBD",
              address: signup.address ?? "TBD",
              city: signup.city ?? "",
              phone: signup.phone ?? "",
            },
            eventDefault: event?.host_family_id && !hostExpired ? getHostFamilyInfo(event.host_family_id) : null,
            // A host typed for this week, else the design's if it is this card's
            template: {
              hostName: (draft?.hostNames as string) || (ownsTemplate ? (design.hostNames as string | undefined) : undefined),
              address: (draft?.address as string) || (ownsTemplate ? (design.address as string | undefined) : undefined),
              city: (draft?.city as string) || (ownsTemplate ? (design.city as string | undefined) : undefined),
              phone: (draft?.phone as string) || (ownsTemplate ? (design.phone as string | undefined) : undefined),
            },
          })
          const contact = inst?.notes?.match(/Contact:\s*(.+)/i)

          nextForms[id] = buildEventForm(kind, {
            defaults: design,
            ownsTemplate,
            draft,
            date,
            hasEvent: !!event,
            offMessage,
            time: inst?.instance_time ? formatTime(inst.instance_time) : null,
            eventTime: event?.default_time ? formatTime(event.default_time) : null,
            host: {
              ...host,
              address: inst?.location_override || host.address,
              phone: contact ? contact[1].trim() : host.phone,
            },
            locationOverride: inst?.location_override,
            zoomLink: event?.zoom_link,
          })
          continue
        }

        const common = extractCommonFields(merged)
        if (kind === "birthday") {
          nextForms[id] = {
            weekLabel: (draft?.weekLabel as string) ?? wl,
            birthdays: (draft?.birthdays as BirthdayFormData["birthdays"]) ?? bdayEntries,
            ...common,
          }
        } else if (kind === "anniversary") {
          nextForms[id] = {
            weekLabel: (draft?.weekLabel as string) ?? wl,
            anniversaries: (draft?.anniversaries as AnniversaryFormData["anniversaries"]) ?? anniEntries,
            ...common,
          }
        } else if (kind === "bulletin") {
          // Auto-fill helpers from this card's signup form, if it has one
          let helpers: BulletinFormData["helpers"] = []
          if (signupLink) {
            const result = await resolveSignupAutoFill(signupLink.formId, signupLink.fieldMap, wkSun)
            if (result.source === "signup" && result.helpers) helpers = result.helpers
          }
          // Keep only hand-added draft events that the calendar doesn't already cover
          const activeTitles = activeEvents.map((e) => e.title.toLowerCase())
          const addedEvents = ((draft?.events as BulletinFormData["events"]) ?? []).filter((de) => {
            const title = de.title.toLowerCase()
            if (liveEvents.some((le) => le.title === de.title)) return false
            return !activeTitles.some((t) => title.includes(t) || t.includes(title))
          })
          nextForms[id] = {
            weekLabel: (draft?.weekLabel as string) ?? `Week of ${wl}`,
            birthdays: (draft?.birthdays as BulletinFormData["birthdays"]) ?? bdayEntries.map((b) => ({ name: b.name, date: b.date })),
            anniversaries: (draft?.anniversaries as BulletinFormData["anniversaries"]) ?? anniEntries.map((a) => ({ names: `${a.husbandName} & ${a.wifeName}`, date: a.date })),
            helpers: (draft?.helpers as BulletinFormData["helpers"]) ?? (helpers.length > 0 ? helpers : ((design.helpers as BulletinFormData["helpers"]) ?? [])),
            events: [...liveEvents, ...addedEvents],
            upcomingEvents: autoUpcoming,
            sectionOrder: (draft?.sectionOrder as BulletinFormData["sectionOrder"]) ?? undefined,
            ...common,
          }
        } else if (kind === "shoebox_ministry") {
          nextForms[id] = {
            dueDate: (merged.dueDate as string) ?? SHOEBOX.dueDate,
            onlineLink: (merged.onlineLink as string) ?? SHOEBOX.onlineLink,
            pdfPath: (merged.pdfPath as string) ?? SHOEBOX.pdfPath,
            ...common,
          }
        }
      }

      setForms(nextForms)
      setSavedSnapshots(structuredClone(nextForms))
      setEventCounts(nextEventCounts)

      // ---- Happening this week: events that have no weekly card of their own ----
      const weeklyTypes = new Set(["birthday", "anniversary", "bible_study", "womens_study", "prayer_meeting", "bulletin", "shoebox_ministry"])
      const found: HappeningEvent[] = []

      for (const evt of activeEvents) {
        if (weeklyTypes.has(mappedEtIdToTemplateType[evt.event_type_id] ?? "")) continue

        let occDate: Date | null = null
        let inst: typeof weekInstances[0] | undefined
        if (evt.recurrence_rule) {
          const occs = getOccurrences(evt.recurrence_rule, wkSun, wkSat)
          if (occs.length > 0) {
            occDate = occs[0]
            inst = weekInstances.find((i) => i.event_id === evt.id && i.instance_date === format(occs[0], "yyyy-MM-dd"))
          }
        } else {
          const evtStart = evt.start_date ? new Date(evt.start_date + "T00:00:00") : null
          const evtEnd = evt.end_date ? new Date(evt.end_date + "T00:00:00") : evtStart
          inst = weekInstances.find((i) => i.event_id === evt.id)
          if (inst) occDate = new Date(inst.instance_date + "T00:00:00")
          else if (evtStart && evtEnd && evtStart <= wkSat && evtEnd >= wkSun) occDate = evtStart >= wkSun ? evtStart : wkSun
        }
        if (!occDate || inst?.status === "cancelled") continue

        const isoDate = format(occDate, "yyyy-MM-dd")
        if (isEventOnBreak(evt.id, isoDate, breaksMap).isOnBreak) continue

        const time = inst?.instance_time ?? evt.default_time
        const type = (eventTypesRes.data ?? []).find((t) => t.id === evt.event_type_id)
        const weekly = type?.comm_type === CUSTOM_WEEKLY
        if (weekly && (type.show_in_dashboard === false || type.is_active === false)) continue

        found.push({
          eventId: evt.id,
          weekly,
          title: evt.title,
          isoDate,
          date: format(occDate, "EEEE, MMMM do"),
          time: time ? formatTime(time) : "",
        })
      }
      // ---- One-off emails: status per event date, and sends still to come ----
      const emails = await listEmails(supabase).catch(() => [])
      const todayISO = format(new Date(), "yyyy-MM-dd")
      for (const h of found) {
        const made = emails.find((e) => e.isActive && e.meta.event?.key === eventKey(h.eventId, h.isoDate))
        if (made) {
          h.email = { id: made.id, state: emailState({ isActive: true, eventDate: made.meta.eventDate }, made.sends, todayISO) }
        }
      }
      found.sort((a, b) => a.isoDate.localeCompare(b.isoDate))
      setHappening(found)
      setUpcomingEmails(
        emails
          .flatMap((e) => {
            const next = e.sends.find(isWaiting)?.scheduled_at
            return next ? [{ id: e.id, name: emailName(e), nextSend: next }] : []
          })
          .sort((a, b) => a.nextSend.localeCompare(b.nextSend))
      )

      // ---- Mailing lists + SMTP configs ----
      setMailingLists(mailingListsRes.data ?? [])
      setSmtpConfigs(smtpConfigsRes.data ?? [])

      // ---- Pre-fill mailing list + SMTP from composed instances (keyed by event_type.id) ----
      const prefilledOptions: Record<string, { mailingListId: string; smtpConfigId: string; additionalRecipients: string }> = {}
      for (const tmpl of visibleTemplates) {
        const ci = composedMap[tmpl.eventTypeId]
        prefilledOptions[tmpl.eventTypeId] = {
          mailingListId: ci?.mailing_list_id || "",
          smtpConfigId: ci?.smtp_config_id || "",
          additionalRecipients: ci?.additional_recipients || "",
        }
      }

      // Prefixes saved with this week's drafts (keyed by event_type.id). Nothing
      // carries over from earlier weeks: "Final Notice" must not stick.
      const resolvedPrefixes: Record<string, string> = {}
      for (const tmpl of visibleTemplates) {
        const ci = composedMap[tmpl.eventTypeId]
        if (ci?.subject_prefix) resolvedPrefixes[tmpl.eventTypeId] = ci.subject_prefix
      }

      // ---- Match dispatches to communication types (keyed by event_type.id) ----
      const weekDispatches = weekDispatchesRes.data ?? []
      const matchedDispatches: Record<string, DispatchRecord | null> = {}
      const counts: Record<string, number> = {}

      // Initialize dispatch tracking for all visible event types
      for (const tmpl of visibleTemplates) {
        matchedDispatches[tmpl.eventTypeId] = null
        counts[tmpl.eventTypeId] = 0
      }

      // Match dispatches by event_type_id (primary) or template_type (fallback for legacy)
      for (const d of weekDispatches) {
        let matched = false

        // Primary: match by event_type_id
        if (d.event_type_id && d.event_type_id in matchedDispatches) {
          const etId = d.event_type_id
          counts[etId] = (counts[etId] || 0) + 1
          if (!matchedDispatches[etId]) matchedDispatches[etId] = d
          matched = true
        }

        // Fallback: match by template_type (for legacy records or records without event_type_id)
        if (!matched && !d.event_type_id && d.template_type) {
          // Find event_type.id that matches this template_type
          const tmpl = visibleTemplates.find(t => t.templateType === d.template_type)
          if (tmpl) {
            const etId = tmpl.eventTypeId
            counts[etId] = (counts[etId] || 0) + 1
            if (!matchedDispatches[etId]) matchedDispatches[etId] = d
            matched = true
          }
        }

        // Last resort: regex match for legacy dispatches without event_type_id or template_type
        if (!matched && !d.event_type_id) {
          for (const [type, matcher] of Object.entries(DISPATCH_MATCHERS)) {
            if (matcher(d.subject)) {
              const tmpl = visibleTemplates.find(t => t.templateType === type)
              if (tmpl) {
                const etId = tmpl.eventTypeId
                counts[etId] = (counts[etId] || 0) + 1
                if (!matchedDispatches[etId]) {
                  matchedDispatches[etId] = d
                }
              }
            }
          }
        }
      }

      setDispatches(matchedDispatches)
      setDispatchCounts(counts)

      // Fallback: pre-fill mailing list + SMTP from dispatches when no composed instance
      for (const tmpl of visibleTemplates) {
        const etId = tmpl.eventTypeId
        if (!prefilledOptions[etId].mailingListId && !prefilledOptions[etId].smtpConfigId) {
          const d = matchedDispatches[etId]
          if (d) {
            prefilledOptions[etId] = {
              mailingListId: d.mailing_list_id || "",
              smtpConfigId: d.smtp_config_id || "",
              additionalRecipients: d.additional_recipients || "",
            }
          }
        }
      }
      // Check event instances for subject overrides (highest priority for events happening this week)
      const instanceSubjectOverrides: Record<string, string> = {}
      const instancePrefixOverrides: Record<string, string> = {}

      for (const inst of weekInstances) {
        // Find the event type for this instance
        const evt = activeEvents.find((e: { id: string; event_type_id: string }) => e.id === inst.event_id)
        if (evt?.event_type_id) {
          // If instance has a subject override, use it
          if (inst.instance_subject) {
            instanceSubjectOverrides[evt.event_type_id] = inst.instance_subject
          }
          if (inst.instance_subject_prefix) {
            instancePrefixOverrides[evt.event_type_id] = inst.instance_subject_prefix
          }
        }
      }

      setCommOptions(prefilledOptions)
      setSubjectOverrides(instanceSubjectOverrides)
      setSubjectPrefixes({ ...resolvedPrefixes, ...instancePrefixOverrides })

      setSignupAutoFills(autoFills as Record<string, AutoFillResult>)

    } catch (err) {
      console.error("Dashboard fetch error:", err)
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard data"
      )
    } finally {
      setLoading(false)
    }
  }


  // ---- Computed status for each communication (keyed by event_type.id or template type) ----
  function getStatus(eventTypeIdOrTemplateType: string): CommunicationStatus {
    const d = dispatches[eventTypeIdOrTemplateType]
    if (!d) return "draft"
    return mapDispatchStatus(d.status)
  }

  function getScheduledAt(eventTypeIdOrTemplateType: string): Date | null {
    const d = dispatches[eventTypeIdOrTemplateType]
    if (!d?.scheduled_at) return null
    return new Date(d.scheduled_at)
  }

  // ---- Subject lines (custom override or auto-generated) ----
  function combineSubject(baseSubject: string, keyOrType: string): string {
    return composeSubject(subjectPrefixes[keyOrType], baseSubject)
  }

  const templateTypeOf = (eventTypeId: string) =>
    BUILTIN_TEMPLATES.find((t) => t.eventTypeId === eventTypeId)?.templateType ?? eventTypeId

  /**
   * The subject that will be sent now: the Calendar's subject for this date if
   * there is one, otherwise the template's, filled with this card's values.
   */
  function getSubject(eventTypeId: string): string {
    const override = subjectOverrides[eventTypeId]
    if (override) return override
    const templateType = templateTypeOf(eventTypeId)
    const form = forms[eventTypeId]
    if (!form) return ""
    const saved = savedSubjectTemplates[templateType]
    if (saved) return interpolate(saved, subjectVars(templateType, form, weekLabel))
    return fallbackSubject(templateType, form, weekLabel)
  }

  // Preview built from the current form ("View Sent Email" shows what actually went out)
  function getLivePreview(eventTypeId: string): string | null {
    const form = forms[eventTypeId]
    if (loading || !form) return null
    const templateType = templateTypeOf(eventTypeId)
    return cardPreview(templateType, form, templateStyles[templateType], weekLabel, getSubject(eventTypeId))
  }

  function getFormData(eventTypeId: string): Record<string, unknown> {
    return (forms[eventTypeId] ?? {}) as unknown as Record<string, unknown>
  }

  function snapshotForm(eventTypeId: string) {
    const form = forms[eventTypeId]
    if (form) setSavedSnapshots((prev) => ({ ...prev, [eventTypeId]: structuredClone(form) }))
  }

  function handleCancelEdit(eventTypeId: string) {
    const snap = savedSnapshots[eventTypeId]
    if (snap) setForm(eventTypeId, structuredClone(snap))
  }

  // ---- Save / Delete instance ----
  async function handleSaveInstance(eventTypeIdOrTemplateType: string) {
    setSavingInstance(eventTypeIdOrTemplateType)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      // Resolve event_type_id and template_type from the key
      const tmpl = BUILTIN_TEMPLATES.find(t => t.eventTypeId === eventTypeIdOrTemplateType)
      const eventTypeId = tmpl?.eventTypeId || null
      const templateType = tmpl?.templateType || eventTypeIdOrTemplateType

      const weekStart = weekStartFor(weekOffset)
      const templateName = tmpl?.label || templateType
      const baseSubject = getSubject(eventTypeIdOrTemplateType)

      const payload = {
        event_type_id: eventTypeId,
        template_type: templateType,
        name: templateName,
        subject: baseSubject,  // Store ONLY base subject (no prefix)
        subject_prefix: subjectPrefixes[eventTypeIdOrTemplateType] || null,  // Store prefix separately
        form_data: draftOverrides(getFormData(eventTypeIdOrTemplateType), savedTemplateData[templateType]),
        mailing_list_id: commOptions[eventTypeIdOrTemplateType].mailingListId || null,
        smtp_config_id: commOptions[eventTypeIdOrTemplateType].smtpConfigId || null,
        additional_recipients: commOptions[eventTypeIdOrTemplateType].additionalRecipients || null,
        is_active: true,
        week_start: weekStart,
        is_recurring: false,
        recur_until: null,
        created_by: user?.id ?? null,
      }

      const existingId = instanceIds[eventTypeIdOrTemplateType]
      if (existingId) {
        const { error, data } = await supabase
          .from("composed_instances")
          .update(payload as never)
          .eq("id", existingId)
          .select('id, subject, subject_prefix')

        if (error) {
          toast.error(`Save failed: ${error.message}`)
        } else {
          toast.success(`${templateName} draft saved`)
          snapshotForm(eventTypeIdOrTemplateType)
          logAudit("composed_instance_updated", "composed_instances", existingId, { name: templateName, type: eventTypeIdOrTemplateType, weekStart })
        }
      } else {
        const { data: inserted, error } = await supabase
          .from("composed_instances")
          .insert(payload as never)
          .select("id")
          .single() as { data: { id: string } | null; error: { message: string } | null }
        if (error) {
          toast.error(`Save failed: ${error.message}`)
        } else {
          toast.success(`${templateName} draft saved`)
          if (inserted?.id) setInstanceIds((prev) => ({ ...prev, [eventTypeIdOrTemplateType]: inserted.id }))
          snapshotForm(eventTypeIdOrTemplateType)
          logAudit("composed_instance_created", "composed_instances", inserted?.id, { name: templateName, type: eventTypeIdOrTemplateType, weekStart })
        }
      }
    } catch {
      toast.error("An unexpected error occurred")
    } finally {
      setSavingInstance(null)
    }
  }

  async function handleDeleteInstance(eventTypeIdOrTemplateType: string) {
    const id = instanceIds[eventTypeIdOrTemplateType]
    if (!id) return
    const label = BUILTIN_TEMPLATES.find((t) => t.eventTypeId === eventTypeIdOrTemplateType)?.label ?? eventTypeIdOrTemplateType
    if (!confirm(`Delete the saved ${label} draft for this week?`)) return

    const supabase = createClient()
    const { error } = await supabase.from("composed_instances").delete().eq("id", id)
    if (error) {
      toast.error(`Delete failed: ${error.message}`)
    } else {
      toast.success("Draft deleted")
      setInstanceIds((prev) => {
        const next = { ...prev }
        delete next[eventTypeIdOrTemplateType]
        return next
      })
      logAudit("composed_instance_deleted", "composed_instances", id, { name: label, type: eventTypeIdOrTemplateType })
      fetchAll()
    }
  }

  async function handleRefreshFromTemplate(templateType: string, eventTypeId: string) {
    const kind = cardKind(templateType)
    const form = forms[eventTypeId]
    if (!form) return
    // A signup host (only recorded when the Calendar has no host for the date) comes first
    const autoFill = signupAutoFills[eventTypeId]
    if (autoFill?.source === "signup" && (kind === "bible_study" || kind === "prayer_meeting")) {
      const current = form as BibleStudyFormData
      setForm(eventTypeId, {
        ...current,
        hostNames: autoFill.hostName || current.hostNames,
        address: autoFill.address || current.address,
        city: autoFill.city || current.city,
        phone: autoFill.phone || current.phone,
      })
      toast.success("Refreshed from signup sheet")
      return
    }

    // Fall back to template defaults
    const tmplData = savedTemplateData[templateType]
    if (!tmplData) {
      toast.error(`No template defaults found for ${templateType}`)
      return
    }
    const ownsTemplate = !templateOwners[templateType] || templateOwners[templateType] === eventTypeId
    setForm(eventTypeId, refreshFromDefaults(kind, form, tmplData, ownsTemplate))
    toast.success("Refreshed from template defaults")
  }

  // ---- Queue / Send ----
  const handleSendNow = async (eventTypeIdOrTemplateType: string) => {
      // Resolve event_type_id and template_type from the key
      const tmpl = BUILTIN_TEMPLATES.find(t => t.eventTypeId === eventTypeIdOrTemplateType)
      const eventTypeId = tmpl?.eventTypeId || eventTypeIdOrTemplateType
      const templateType = tmpl?.templateType || eventTypeIdOrTemplateType

      const html = getLivePreview(eventTypeId)
      if (!html) {
        toast.error("No content to send. Please add data first.")
        return
      }

      // Track if this is a reminder (resending an already sent email)
      const currentStatus = getStatus(eventTypeId)
      const isReminder = currentStatus === "sent" || currentStatus === "scheduled"

      // Get base subject - for reminders, generate fresh (skip old sent subject)
      const baseSubject = getSubject(eventTypeId)

      // Apply ONLY user's explicit prefix (if they set one)
      // Prefix is layered at runtime, never stored in DB
      const finalSubject = subjectPrefixes[eventTypeId]?.trim()
        ? combineSubject(baseSubject, eventTypeId)
        : baseSubject

      const opts = commOptions[eventTypeId]
      if (!opts.mailingListId && !opts.additionalRecipients.trim()) {
        toast.error("Please select a mailing list or add recipient emails before sending.")
        return
      }
      if (!opts.smtpConfigId) {
        toast.error("Please select a Send From account before sending.")
        return
      }

      setSendingType(eventTypeId)
      try {
        const supabase = createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()

        const dispatchWeekStart = weekStartFor(weekOffset)

        // Auto-save draft before dispatching so form data persists
        // IMPORTANT: Store ONLY base subject (no prefix) to avoid accumulation
        const templateName = tmpl?.label || templateType
        const draftPayload = {
          event_type_id: tmpl?.eventTypeId || null,
          template_type: templateType,
          name: templateName,
          subject: baseSubject,  // Store base subject WITHOUT prefix
          subject_prefix: subjectPrefixes[eventTypeId] || null,  // Store prefix separately
          form_data: draftOverrides(getFormData(eventTypeId), savedTemplateData[templateType]),
          mailing_list_id: opts.mailingListId || null,
          smtp_config_id: opts.smtpConfigId || null,
          additional_recipients: opts.additionalRecipients.trim() || null,
          is_active: true,
          week_start: dispatchWeekStart,
          is_recurring: false,
          recur_until: null,
          created_by: user?.id ?? null,
        }
        const existingDraftId = instanceIds[eventTypeId]
        if (existingDraftId) {
          await supabase.from("composed_instances").update(draftPayload as never).eq("id", existingDraftId)
        } else {
          const { data: newDraft } = await supabase.from("composed_instances").insert(draftPayload as never).select("id").single() as { data: { id: string } | null }
          if (newDraft) setInstanceIds((prev) => ({ ...prev, [eventTypeId]: newDraft.id }))
        }
        snapshotForm(eventTypeId)

        // Resolve recipient count for confirmation dialog
        let recipientCount = 0
        if (opts.mailingListId) {
          const { count } = await supabase.from("mailing_list_members").select("*", { count: "exact", head: true }).eq("mailing_list_id", opts.mailingListId)
          recipientCount = count ?? 0
        }
        const extraCount = opts.additionalRecipients.trim() ? opts.additionalRecipients.split(",").filter(Boolean).length : 0
        const totalRecipients = recipientCount + extraCount
        const listName = mailingLists.find((ml) => ml.id === opts.mailingListId)?.name || "Direct recipients"

        // Show confirmation dialog instead of sending immediately
        setSendConfirm({ open: true, eventTypeId, subject: finalSubject, recipientCount: totalRecipients, listName, isReminder })
        setSendingType(null)
        return
      } catch {
        toast.error("An unexpected error occurred")
      } finally {
        setSendingType(null)
      }
  }

  async function handleQueue(eventTypeIdOrTemplateType: string) {
    // Resolve event_type_id and template_type from the key
    const tmpl = BUILTIN_TEMPLATES.find(t => t.eventTypeId === eventTypeIdOrTemplateType)
    const eventTypeId = tmpl?.eventTypeId || null
    const templateType = tmpl?.templateType || eventTypeIdOrTemplateType

    const html = getLivePreview(eventTypeIdOrTemplateType)
    const baseSubject = getSubject(eventTypeIdOrTemplateType)
    const subject = combineSubject(baseSubject, eventTypeIdOrTemplateType)
    if (!html) { toast.error("No content to queue. Please add data first."); return }

    const opts = commOptions[eventTypeIdOrTemplateType]
    if (!opts.mailingListId && !opts.additionalRecipients.trim()) {
      toast.error("Please select a mailing list or add recipient emails before queuing.")
      return
    }
    if (!opts.smtpConfigId) {
      toast.error("Please select a Send From account before queuing.")
      return
    }

    setSendingType(eventTypeIdOrTemplateType)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      const dispatchWeekStart = weekStartFor(weekOffset)

      // Auto-save draft
      const templateName = tmpl?.label || templateType
      const draftPayload = {
        event_type_id: eventTypeId,
        template_type: templateType,
        name: templateName,
        subject: baseSubject,  // Store base subject WITHOUT prefix
        subject_prefix: subjectPrefixes[eventTypeIdOrTemplateType] || null,  // Store prefix separately
        form_data: draftOverrides(getFormData(eventTypeIdOrTemplateType), savedTemplateData[templateType]),
        mailing_list_id: opts.mailingListId || null,
        smtp_config_id: opts.smtpConfigId || null,
        additional_recipients: opts.additionalRecipients.trim() || null,
        is_active: true,
        week_start: dispatchWeekStart,
        is_recurring: false,
        recur_until: null,
        created_by: user?.id ?? null,
      }
      const existingDraftId = instanceIds[eventTypeIdOrTemplateType]
      if (existingDraftId) {
        await supabase.from("composed_instances").update(draftPayload as never).eq("id", existingDraftId)
      } else {
        const { data: newDraft } = await supabase.from("composed_instances").insert(draftPayload as never).select("id").single() as { data: { id: string } | null }
        if (newDraft) setInstanceIds((prev) => ({ ...prev, [eventTypeIdOrTemplateType]: newDraft.id }))
      }
      snapshotForm(eventTypeIdOrTemplateType)

      // Insert into dispatch_queue as "pending" (for review, not sent)
      const { error } = await supabase
        .from("dispatch_queue")
        .insert({
          event_type_id: eventTypeId,
          subject,
          body_html: html,
          scheduled_at: new Date().toISOString(),
          status: "pending",
          template_type: templateType,
          week_start: dispatchWeekStart,
          mailing_list_id: opts.mailingListId || null,
          smtp_config_id: opts.smtpConfigId || null,
          additional_recipients: opts.additionalRecipients.trim() || null,
          created_by: user?.id ?? null,
        } as never)

      if (error) {
        toast.error(`Failed to queue: ${error.message}`)
      } else {
        toast.success(`"${subject}" queued for review. Approve it in Dispatch.`)
        setDispatchCounts((prev) => ({ ...prev, [eventTypeIdOrTemplateType]: (prev[eventTypeIdOrTemplateType] || 0) + 1 }))
        await logAudit("dispatch_queued", "dispatch_queue", null, { subject, commType: eventTypeIdOrTemplateType })
      }
    } catch {
      toast.error("An unexpected error occurred")
    } finally {
      setSendingType(null)
    }
  }

  const executeSend = async () => {
    if (!sendConfirm.eventTypeId) return
    const eventTypeIdOrTemplateType = sendConfirm.eventTypeId

    // Resolve event_type_id and template_type from the key
    const tmpl = BUILTIN_TEMPLATES.find(t => t.eventTypeId === eventTypeIdOrTemplateType)
    const eventTypeId = tmpl?.eventTypeId || null
    const templateType = tmpl?.templateType || eventTypeIdOrTemplateType

    const subject = sendConfirm.subject
    const isReminder = sendConfirm.isReminder
    setSendConfirm((prev) => ({ ...prev, open: false }))
    setSendingType(eventTypeIdOrTemplateType)

    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      const opts = commOptions[eventTypeIdOrTemplateType]
      const html = getLivePreview(eventTypeIdOrTemplateType)
      const dispatchWeekStart = weekStartFor(weekOffset)

      const { data: inserted, error } = await supabase
          .from("dispatch_queue")
          .insert({
            event_type_id: eventTypeId,
            subject,
            body_html: html,
            scheduled_at: new Date().toISOString(),
            status: "pending",
            template_type: templateType,
            week_start: dispatchWeekStart,
            mailing_list_id: opts.mailingListId || null,
            smtp_config_id: opts.smtpConfigId || null,
            additional_recipients: opts.additionalRecipients.trim() || null,
            created_by: user?.id ?? null,
          } as never)
          .select("id")
          .single() as { data: { id: string } | null; error: { message: string } | null }

        if (error) {
          toast.error(`Failed: ${error.message}`)
        } else {
          // Immediately send via API
          const result = await deliverOrFail(supabase, inserted!.id, async (dispatchId) => {
            const res = await fetchWithCsrf("/api/dispatch/send", {
              method: "POST",
              body: JSON.stringify({ dispatchId }),
            })
            if (res.ok) return { ok: true }
            const err = await res.json().catch(() => ({}))
            return { ok: false, error: err.error }
          })

          if (result.ok) {
            toast.success(isReminder ? `Reminder sent!` : `"${subject}" sent to ${sendConfirm.recipientCount} recipients!`)
          } else {
            toast.error(`Send failed: ${result.error}. You can retry it from Dispatch.`)
          }
          setDispatches((prev) => ({
            ...prev,
            [eventTypeIdOrTemplateType]: {
              id: inserted?.id ?? "local",
              subject,
              body_html: html,
              status: result.ok ? "sent" : "failed",
              scheduled_at: new Date().toISOString(),
              sent_at: null,
              created_at: new Date().toISOString(),
              event_type_id: eventTypeId,
              template_type: templateType,
              week_start: dispatchWeekStart,
              mailing_list_id: opts.mailingListId || null,
              smtp_config_id: opts.smtpConfigId || null,
              additional_recipients: opts.additionalRecipients.trim() || null,
            },
          }))
          setDispatchCounts((prev) => ({
            ...prev,
            [eventTypeIdOrTemplateType]: (prev[eventTypeIdOrTemplateType] || 0) + 1,
          }))

          await logAudit(
            isReminder ? "dispatch_reminder_sent" : "dispatch_created",
            "dispatch_queue",
            inserted?.id,
            { subject, commType: eventTypeIdOrTemplateType, isReminder }
          )
        }
      } catch {
        toast.error("An unexpected error occurred")
      } finally {
        setSendingType(null)
      }
  }

  async function handleTestSend(eventTypeIdOrTemplateType: string) {
    // Resolve event_type_id and template_type from the key
    const tmpl = BUILTIN_TEMPLATES.find(t => t.eventTypeId === eventTypeIdOrTemplateType)
    const templateType = tmpl?.templateType || eventTypeIdOrTemplateType

    const html = getLivePreview(eventTypeIdOrTemplateType)
    if (!html) { toast.error("No content to send."); return }
    const opts = commOptions[eventTypeIdOrTemplateType]
    if (!opts.smtpConfigId) { toast.error("Select a Send From account first."); return }
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const adminEmail = user?.email
    if (!adminEmail) { toast.error("Could not determine your email."); return }
    const baseSubject = getSubject(eventTypeIdOrTemplateType)
    const subject = combineSubject(baseSubject, eventTypeIdOrTemplateType)
    try {
      const res = await fetch("/api/dispatch/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, html, smtpConfigId: opts.smtpConfigId, toEmail: adminEmail }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        toast.error(`Test send failed: ${error}`)
      } else {
        toast.success(`Test email sent to ${adminEmail}`)
      }
    } catch { toast.error("Test send failed") }
  }

  async function viewSentEmail(eventTypeIdOrTemplateType: string) {
    const d = dispatches[eventTypeIdOrTemplateType]
    if (!d?.body_html) return
    const supabase = createClient()
    let mailingListName = ""
    let recipientCount = 0
    let smtpFrom = ""
    if (d.mailing_list_id) {
      const { data: ml } = await supabase.from("mailing_lists").select("name").eq("id", d.mailing_list_id).single() as { data: { name: string } | null }
      mailingListName = ml?.name ?? ""
      const { count } = await supabase.from("mailing_list_members").select("*", { count: "exact", head: true }).eq("mailing_list_id", d.mailing_list_id)
      recipientCount = count ?? 0
    }
    if (d.smtp_config_id) {
      const { data: smtp } = await supabase.from("smtp_configs").select("from_email").eq("id", d.smtp_config_id).single() as { data: { from_email: string } | null }
      smtpFrom = smtp?.from_email ?? ""
    }
    setSentEmailPreview({ subject: d.subject, html: d.body_html, sentAt: d.sent_at ?? undefined, mailingListName, recipientCount, smtpFrom, additionalRecipients: d.additional_recipients ?? undefined })
  }

  // ---- Stat card config ----
  const statCards: StatCardConfig[] | null = stats
    ? [
        {
          title: "Families",
          value: stats.totalFamilies,
          icon: Home,
          color: "text-blue-600 dark:text-blue-400",
          bg: "bg-blue-100 dark:bg-blue-950/40",
          href: "/members?view=family&filter=active",
        },
        {
          title: "Members",
          value: stats.activeMembers,
          icon: Users,
          color: "text-emerald-600 dark:text-emerald-400",
          bg: "bg-emerald-100 dark:bg-emerald-950/40",
          href: "/members?filter=active",
        },
        {
          title: "Birthdays (7d)",
          value: stats.upcomingBirthdays,
          icon: Cake,
          color: "text-purple-600 dark:text-purple-400",
          bg: "bg-purple-100 dark:bg-purple-950/40",
          href: "/reports",
        },
        {
          title: "Pending",
          value: stats.pendingDispatches,
          icon: Clock,
          color: "text-amber-700 dark:text-amber-400",
          bg: "bg-amber-100 dark:bg-amber-950/40",
          href: "/dispatch",
        },
      ]
    : null

  // ---- Error state ----
  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Communication Hub
          </h1>
          <p className="text-sm text-muted-foreground">
            Week of {weekLabel || "..."}
          </p>
        </div>
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm text-destructive">
              Failed to load data: {error}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => fetchAll()}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ---- Main render ----
  return (
    <div className="space-y-6">
      {/* ── Header ────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {weekOffset === 0 ? "This Week" : weekOffset === 1 ? "Next Week" : weekOffset === -1 ? "Last Week" : weekOffset > 0 ? `${weekOffset} Weeks Ahead` : `${Math.abs(weekOffset)} Weeks Ago`}
          </h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {weekLabel || "..."}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setWeekOffset((w) => w - 1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant={weekOffset === 0 ? "default" : "outline"}
            size="sm"
            onClick={() => setWeekOffset(0)}
          >
            This Week
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setWeekOffset((w) => w + 1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {/* Quick link to Calendar */}
      {!loading && (
        <div className="flex items-center justify-end">
          <Link href="/calendar" className="text-xs text-muted-foreground hover:text-primary transition-colors">
            View schedule on Calendar →
          </Link>
        </div>
      )}

      {/* ── Communication Summary Tabs ────────────────────────── */}
      {loading ? (
        <div className="space-y-4">
          <div className="flex gap-2">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-28 rounded-full" />)}
          </div>
          <CardSkeleton />
        </div>
      ) : (
        <div className="space-y-4">

          {(() => {
            const summaryOf = Object.fromEntries(
              BUILTIN_TEMPLATES.flatMap((t) => {
                const form = forms[t.eventTypeId]
                return form ? [[t.eventTypeId, cardSummary(t.templateType, form)]] : []
              })
            )

            /** The edit form for one card: its kind picks the fields, its event type the data. */
            function editForm(eventTypeId: string, templateType: string) {
              const form = forms[eventTypeId]
              if (!form) return null
              const change = (next: CardForm | ((prev: never) => CardForm)) => setForm(eventTypeId, next as CardForm)
              switch (cardKind(templateType)) {
                case "birthday": return <BirthdayEditForm data={form as BirthdayFormData} onChange={change} />
                case "anniversary": return <AnniversaryEditForm data={form as AnniversaryFormData} onChange={change} />
                case "bible_study": return <BibleStudyEditForm data={form as BibleStudyFormData} onChange={change} />
                case "womens_study": return <WomensStudyEditForm data={form as WomensStudyFormData} onChange={change} />
                case "prayer_meeting": return <PrayerMeetingEditForm data={form as PrayerMeetingFormData} onChange={change} />
                case "shoebox_ministry": return <ShoeboxMinistryEditForm data={form as ShoeboxMinistryFormData} onChange={change} />
                case "bulletin": {
                  const update = (next: (prev: BulletinFormData) => BulletinFormData) => setForm<BulletinFormData>(eventTypeId, next)
                  return <BulletinEditForm data={form as BulletinFormData} onChange={change} onWeeksChange={async (weeks) => {
                update((prev) => ({ ...prev, weeksAhead: weeks }))
                const supabase = createClient()
                const baseDate = addDays(new Date(), weekOffset * 7)
                const wkEnd = format(endOfWeek(baseDate, { weekStartsOn: 0 }), "yyyy-MM-dd")

                // Always fetch promoted events (promote_from based)
                let promoItems: { title: string; details: string }[] = []
                try {
                  const { data: promoEvents } = await supabase
                    .from("events")
                    .select("id, title, default_time, promote_from")
                    .eq("is_active", true)
                    .not("promote_from", "is", null)
                    .lte("promote_from", wkEnd)
                    .returns<{ id: string; title: string; default_time: string | null; promote_from: string }[]>()
                  const promoIds = (promoEvents ?? []).map((e) => e.id)
                  if (promoIds.length > 0) {
                    const { data: promoInst } = await supabase
                      .from("event_instances")
                      .select("event_id, instance_date, instance_time, status")
                      .in("event_id", promoIds)
                      .gt("instance_date", wkEnd)
                      .neq("status", "cancelled")
                      .order("instance_date")
                      .returns<{ event_id: string; instance_date: string; instance_time: string | null; status: string }[]>()
                    const seen = new Set<string>()
                    for (const inst of promoInst ?? []) {
                      if (seen.has(inst.event_id)) continue
                      seen.add(inst.event_id)
                      const evt = promoEvents!.find((e) => e.id === inst.event_id)
                      if (!evt) continue
                      const time = inst.instance_time ?? evt.default_time
                      const dateStr = format(new Date(inst.instance_date + "T00:00:00"), "EEEE, MMM d")
                      promoItems.push({ title: evt.title, details: time ? `${dateStr} at ${formatTime(time)}` : dateStr })
                    }
                  }
                } catch { /* promote_from column may not exist yet */ }

                if (weeks <= 1) {
                  update((prev) => ({ ...prev, upcomingEvents: promoItems }))
                  return
                }

                // Also fetch slider-based future instances
                const nextStart = format(addDays(startOfWeek(baseDate, { weekStartsOn: 0 }), 7), "yyyy-MM-dd")
                const futureEnd = format(addDays(startOfWeek(baseDate, { weekStartsOn: 0 }), weeks * 7 - 1), "yyyy-MM-dd")
                const { data: futureInstances } = await supabase
                  .from("event_instances")
                  .select("event_id, instance_date, instance_time, status, events(title, default_time, event_type_id, event_types(name))")
                  .gte("instance_date", nextStart)
                  .lte("instance_date", futureEnd)
                  .neq("status", "cancelled")
                  .returns<{ event_id: string; instance_date: string; instance_time: string | null; status: string; events: { title: string; default_time: string | null; event_type_id: string; event_types: { name: string } | null } | null }[]>()
                const sliderItems: { title: string; details: string }[] = []
                for (const inst of futureInstances ?? []) {
                  if (!inst.events) continue
                  const etName = inst.events.event_types?.name ?? ""
                  if (["birthday", "anniversary", "bulletin"].includes(etName)) continue
                  const time = inst.instance_time ?? inst.events.default_time
                  const dateStr = format(new Date(inst.instance_date + "T00:00:00"), "EEEE, MMM d")
                  sliderItems.push({ title: inst.events.title, details: time ? `${dateStr} at ${time}` : dateStr })
                }

                // Merge: promoted first, then slider items (deduped by title)
                const promoTitles = new Set(promoItems.map((p) => p.title))
                const merged = [...promoItems, ...sliderItems.filter((s) => !promoTitles.has(s.title))]
                update((prev) => ({ ...prev, upcomingEvents: merged }))
              }} onRefreshFromDb={() => {
                update((prev) => ({
                  ...prev,
                  birthdays: dbBdayEntries.map((b) => ({ name: b.name, date: b.date })),
                  anniversaries: dbAnniEntries.map((a) => ({ names: `${a.husbandName} & ${a.wifeName}`, date: a.date })),
                  events: [...dbBulletinEvents, ...prev.events.filter((e) => !dbBulletinEvents.some((ae) => ae.title === e.title))],
                }))
              }} />
                }
                default: return null
              }
            }

            return <>
          {/* ── Mini-card grid ── */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {BUILTIN_TEMPLATES.map(({ eventTypeId, templateType, label, color, icon: DefaultIcon }) => {
              const TIcon = etIdToIcons[eventTypeId] ? getIconComponent(etIdToIcons[eventTypeId]) : DefaultIcon
              const status = getStatus(eventTypeId)
              const count = dispatchCounts[eventTypeId]
              const hasData = !!summaryOf[eventTypeId]?.hasContent
              const hasDraft = !!instanceIds[eventTypeId]
              const isSelected = activeCardKey === eventTypeId

              return (
                <button
                  key={eventTypeId}
                  onClick={() => { setActiveCardKey(eventTypeId); showCardEditor() }}
                  className={`relative flex items-start gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-sm ${
                    isSelected
                      ? "ring-2 ring-offset-1 shadow-sm"
                      : hasData
                      ? "border-border hover:border-foreground/20"
                      : "border-dashed border-muted-foreground/20 opacity-60"
                  }`}
                  style={isSelected ? { borderColor: color, "--tw-ring-color": color } as React.CSSProperties : undefined}
                >
                  {/* Left accent + icon */}
                  <div
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: color + "15", color }}
                  >
                    <TIcon className="size-4" />
                  </div>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">{label}</span>
                      {(eventCounts[eventTypeId] ?? 0) > 1 && (
                        <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {eventCounts[eventTypeId]} events
                        </span>
                      )}
                      {/* Status badges */}
                      {status === "sent" && count > 0 && (
                        <>
                          <span
                            role="link"
                            tabIndex={0}
                            className="shrink-0 cursor-pointer rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50"
                            onClick={(e) => { e.stopPropagation(); window.location.href = `/dispatch?status=sent&type=${templateType}` }}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); window.location.href = `/dispatch?status=sent&type=${templateType}` } }}
                          >
                            Sent{count > 1 ? ` ${count}x` : ""}
                          </span>
                          {dispatches[eventTypeId]?.body_html && (
                            <span
                              role="link"
                              tabIndex={0}
                              className="shrink-0 cursor-pointer text-[10px] font-medium text-green-600 hover:text-green-800 hover:underline dark:text-green-400"
                              onClick={(e) => { e.stopPropagation(); viewSentEmail(eventTypeId) }}
                              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); viewSentEmail(eventTypeId) } }}
                            >
                              View
                            </span>
                          )}
                        </>
                      )}
                      {status === "scheduled" && (
                        <span
                          role="link"
                          tabIndex={0}
                          className="shrink-0 cursor-pointer rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:hover:bg-amber-900/50"
                          onClick={(e) => { e.stopPropagation(); window.location.href = `/dispatch?status=pending&type=${templateType}` }}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); window.location.href = `/dispatch?status=pending&type=${templateType}` } }}
                        >
                          Queued
                        </span>
                      )}
                      {hasDraft && status === "draft" && (
                        <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                          Draft
                          <span
                            role="button"
                            tabIndex={0}
                            className="ml-0.5 rounded-full hover:bg-blue-200 dark:hover:bg-blue-800 p-0.5 -mr-0.5 cursor-pointer"
                            title="Clear draft — revert to defaults"
                            onClick={(e) => { e.stopPropagation(); handleDeleteInstance(eventTypeId) }}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); handleDeleteInstance(eventTypeId) } }}
                          >
                            <X className="size-2.5" />
                          </span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">
                      {summaryOf[eventTypeId]?.short}
                    </p>
                    {(() => {
                      const d = dispatches[eventTypeId]
                      const sentTs = formatRelativeTime(d?.sent_at)
                      const modTs = formatRelativeTime(instanceUpdatedAt[eventTypeId])
                      if (sentTs) return <p className="mt-0.5 text-[10px] text-green-600 dark:text-green-400">Sent {sentTs}</p>
                      if (modTs && hasDraft) return <p className="mt-0.5 text-[10px] text-blue-600 dark:text-blue-400">Modified {modTs}</p>
                      if (weekOffset < 0 && !hasDraft && status === "draft" && hasData) return <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">Not dispatched</p>
                      if (!hasData && (templateType === "bible_study" || templateType === "womens_study" || templateType === "prayer_meeting" || templateType === "mountain_house_bible_study")) {
                        return <Link href="/calendar" className="mt-0.5 text-[10px] text-primary hover:underline" onClick={(e) => e.stopPropagation()}>Set up schedule</Link>
                      }
                      return null
                    })()}
                  </div>

                  {/* Active dot */}
                  {hasData && (
                    <span className="absolute right-2 top-2 size-2 rounded-full" style={{ backgroundColor: color }} />
                  )}
                </button>
              )
            })}
          </div>

          {upcomingEmails.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-medium text-muted-foreground">Scheduled emails</h2>
              {upcomingEmails.map((e) => (
                <Link key={e.id} href={`/emails?open=${e.id}`} className="flex min-h-[44px] items-center gap-3 rounded-xl border p-3 hover:shadow-sm">
                  <Mail className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{e.name}</span>
                  {isOverdue(e.nextSend) ? (
                    <span className="shrink-0 text-xs font-medium text-destructive">Not sent, was due {format(new Date(e.nextSend), "EEE, MMM d")}</span>
                  ) : (
                    <span className="shrink-0 text-xs text-muted-foreground">Next send {format(new Date(e.nextSend), "EEE, MMM d")}</span>
                  )}
                </Link>
              ))}
            </section>
          )}

          {[
            { heading: "Your weekly emails", rows: happening.filter((h) => h.weekly) },
            { heading: "Also happening this week", rows: happening.filter((h) => !h.weekly) },
          ].map(({ heading, rows }) => rows.length > 0 && (
            <section key={heading} className="space-y-2">
              <h2 className="text-sm font-medium text-muted-foreground">{heading}</h2>
              {rows.map((h) => (
                <div key={`${h.eventId}:${h.isoDate}`} className="flex items-center gap-3 rounded-xl border border-dashed p-3">
                  <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{h.title}</span>
                    <span className="block text-xs text-muted-foreground">{h.date}{h.time ? ` at ${h.time}` : ""}</span>
                  </span>
                  {h.email && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium capitalize">{h.email.state}</span>}
                  <Link href={h.email ? `/emails?open=${h.email.id}` : createEmailHref({ eventId: h.eventId, date: h.isoDate })}>
                    <Button variant="outline" size="sm" className="min-h-[44px]">{h.email ? "Open" : "Create email"}</Button>
                  </Link>
                </div>
              ))}
            </section>
          ))}

          {/* ── Settings links ── */}
          <div className="flex justify-end gap-2">
            <Link href="/event-types">
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground gap-1">
                <Settings2 className="size-3.5" />
                Event Types
              </Button>
            </Link>
            <Link href="/settings/templates">
              <Button variant="ghost" size="sm" className="text-xs text-muted-foreground gap-1">
                <Settings2 className="size-3.5" />
                Template Visibility
              </Button>
            </Link>
          </div>

          {/* ── Expanded card detail ── */}
          <div id="card-editor" className="scroll-mt-2" />
          {BUILTIN_TEMPLATES.find((t) => t.eventTypeId === activeCardKey) && (() => {
            const tmpl = BUILTIN_TEMPLATES.find((t) => t.eventTypeId === activeCardKey)
            if (!tmpl) return null // Template not loaded yet
            const eventTypeId = tmpl.eventTypeId
            const templateType = tmpl.templateType

            // Build status indicators for the full card
            const summaries = [...(summaryOf[eventTypeId]?.lines ?? [])]
            const status = getStatus(eventTypeId)
            const count = dispatchCounts[eventTypeId]
            const hasDraft = !!instanceIds[eventTypeId]

            const d = dispatches[eventTypeId]
            const sentTs = d?.sent_at ? format(new Date(d.sent_at), "MMM d 'at' h:mm a") : null
            if (status === "sent" && count > 0) {
              summaries.push(`✅ Email sent${count > 1 ? ` (${count}x)` : ""}${sentTs ? ` — ${sentTs}` : ""}`)
            } else if (status === "scheduled") {
              summaries.push("⏳ Queued for dispatch")
            }
            if (inactiveNotes[templateType]) summaries.push(inactiveNotes[templateType])
            if (hasDraft) {
              const modTs = instanceUpdatedAt[eventTypeId]
              const modLabel = modTs ? formatRelativeTime(modTs) : null
              summaries.push(`📌 Draft${modLabel ? ` — modified ${modLabel}` : ""}`)
            }

            return (
              <WeeklyCommunicationCard
                key={eventTypeId}
                title={tmpl.label}
                accentColor={tmpl.color}
                icon={etIdToIcons[eventTypeId] ? getIconComponent(etIdToIcons[eventTypeId]) : tmpl.icon}
                status={getStatus(eventTypeId)}
                summaryLines={summaries}
                subject={getSubject(eventTypeId)}
                subjectPrefix={subjectPrefixes[eventTypeId] || ""}
                scheduledAt={getScheduledAt(eventTypeId)}
                previewHtml={getLivePreview(eventTypeId)}
                resourceLinks={summaryOf[eventTypeId]?.links ?? []}
                onQueue={() => handleQueue(eventTypeId)}
                onSendNow={() => handleSendNow(eventTypeId)}
                onTestSend={() => handleTestSend(eventTypeId)}
                onSave={() => handleSaveInstance(eventTypeId)}
                onDelete={() => handleDeleteInstance(eventTypeId)}
                onCancel={() => handleCancelEdit(eventTypeId)}
                onRefresh={() => handleRefreshFromTemplate(templateType, eventTypeId)}
                saving={savingInstance === eventTypeId}
                hasInstance={!!instanceIds[eventTypeId]}
                mailingLists={mailingLists}
                smtpConfigs={smtpConfigs}
                selectedMailingList={commOptions[eventTypeId]?.mailingListId || ""}
                onMailingListChange={(id) => setCommOptions((prev) => ({ ...prev, [eventTypeId]: { ...(prev[eventTypeId] || { mailingListId: "", smtpConfigId: "", additionalRecipients: "" }), mailingListId: id } }))}
                selectedSmtpConfig={commOptions[eventTypeId]?.smtpConfigId || ""}
                onSmtpConfigChange={(id) => setCommOptions((prev) => ({ ...prev, [eventTypeId]: { ...(prev[eventTypeId] || { mailingListId: "", smtpConfigId: "", additionalRecipients: "" }), smtpConfigId: id } }))}
                sendCount={dispatchCounts[eventTypeId] || 0}
                additionalRecipients={commOptions[eventTypeId]?.additionalRecipients || ""}
                onAdditionalRecipientsChange={(v) => setCommOptions((prev) => ({ ...prev, [eventTypeId]: { ...(prev[eventTypeId] || { mailingListId: "", smtpConfigId: "", additionalRecipients: "" }), additionalRecipients: v } }))}
                autoFilledFrom={signupAutoFills[eventTypeId]?.formTitle ?? null}
              >
                {editForm(eventTypeId, templateType)}
              </WeeklyCommunicationCard>
            )
          })()}
        </>
          })()}
        </div>
      )}

      {/* ── Sending overlay (subtle) ──────────────────────────── */}
      {sendingType && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
            <Loader2 className="size-4 animate-spin" />
            Queuing dispatch...
          </div>
        </div>
      )}

      {/* Sent email preview dialog */}
      <Sheet open={!!sentEmailPreview} onOpenChange={(open) => { if (!open) setSentEmailPreview(null) }}>
        <SheetContent side="right" className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Sent Email</SheetTitle>
          </SheetHeader>
          <div className="flex-1 space-y-4 px-4 pb-4">
            {sentEmailPreview?.subject && (
              <p className="text-sm font-medium">{sentEmailPreview.subject}</p>
            )}
            {sentEmailPreview && (sentEmailPreview.sentAt || sentEmailPreview.mailingListName || sentEmailPreview.smtpFrom) && (
              <div className="rounded-lg border bg-muted/50 p-3 space-y-1 text-xs text-muted-foreground">
                {sentEmailPreview.sentAt && (
                  <p><span className="font-medium text-foreground">Sent:</span> {format(new Date(sentEmailPreview.sentAt), "MMM d, yyyy 'at' h:mm a")}</p>
                )}
                {sentEmailPreview.smtpFrom && (
                  <p><span className="font-medium text-foreground">From:</span> {sentEmailPreview.smtpFrom}</p>
                )}
                {sentEmailPreview.mailingListName && (
                  <p><span className="font-medium text-foreground">To:</span> {sentEmailPreview.mailingListName}{sentEmailPreview.recipientCount ? ` (${sentEmailPreview.recipientCount} recipients)` : ""}</p>
                )}
                {sentEmailPreview.additionalRecipients && (
                  <p><span className="font-medium text-foreground">CC:</span> {sentEmailPreview.additionalRecipients}</p>
                )}
              </div>
            )}
            <div
              className="rounded-lg border bg-white p-4 dark:bg-slate-900"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(sentEmailPreview?.html ?? "") }}
            />
          </div>
          <SheetFooter>
            <SheetClose render={<Button variant="outline" />}>Close</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Send confirmation dialog */}
      <Dialog open={sendConfirm.open} onOpenChange={(open) => { if (!open) setSendConfirm((prev) => ({ ...prev, open: false })) }}>
        <DialogContent className="sm:max-w-md gap-3">
          <DialogHeader>
            <DialogTitle>Confirm Send</DialogTitle>
            <DialogDescription>
              {sendConfirm.isReminder ? "Send a reminder?" : "Ready to send this email?"}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/50 p-3 space-y-1.5">
            <p className="text-sm font-medium break-words">{sendConfirm.subject}</p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Mail className="size-3.5 shrink-0" />
              <span>{sendConfirm.recipientCount} recipient{sendConfirm.recipientCount !== 1 ? "s" : ""}</span>
              <span className="text-muted-foreground/60">·</span>
              <span>{sendConfirm.listName}</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSendConfirm((prev) => ({ ...prev, open: false }))}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => executeSend()}>
              <Send className="size-3.5" />
              {sendConfirm.isReminder ? "Send Reminder" : "Send Now"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
