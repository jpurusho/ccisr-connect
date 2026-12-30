"use client"

import { useState, useEffect } from "react"
import { createEmailHref } from "@/lib/emails/event-details"
import { templateRegistry } from "@/lib/template-registry"
import Link from "next/link"
import { format } from "date-fns"
import { createClient } from "@/lib/supabase/client"
import { statusLabel } from "@/lib/date-utils"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  CalendarDays,
  Clock,
  MapPin,
  Mail,
  StickyNote,
  Video,
  Cake,
  Heart,
  Users,
  Pencil,
  Trash2,
  Eye,
  Loader2,
  ExternalLink,
  Ban,
  RotateCcw,
  PauseCircle,
  X,
  Check,
} from "lucide-react"
import { toast } from "sonner"
import type { CalendarEvent } from "./types"
import { writeError } from "@/lib/calendar-utils"

interface EventDetailDialogProps {
  event: CalendarEvent | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit?: (event: CalendarEvent) => void
  onEditInstance?: (event: CalendarEvent) => void
  onDelete?: (event: CalendarEvent) => void
  onCancelInstance?: (event: CalendarEvent) => void
  onRestoreInstance?: (event: CalendarEvent) => void
  onViewDispatchEmail?: (event: CalendarEvent) => void
  onDateUpdated?: () => void
}


const statusColors: Record<string, string> = {
  confirmed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  draft: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  cancelled: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  on_break: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

function daysInMonth(month: number): number {
  return new Date(2024, month, 0).getDate()
}

function DateEditInline({ event, onSaved }: { event: CalendarEvent; onSaved: () => void }) {
  const currentMonth = event.date.getMonth() + 1
  const currentDay = event.date.getDate()
  const [month, setMonth] = useState(currentMonth)
  const [day, setDay] = useState(currentDay)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)

  const maxDay = daysInMonth(month)
  const changed = month !== currentMonth || day !== currentDay

  async function save() {
    setSaving(true)
    const supabase = createClient()

    if (event.kind === "birthday" && event.memberId) {
      const failed = writeError(await supabase
        .from("members")
        .update({ birth_month: month, birth_day: day } as never)
        .eq("id", event.memberId)
        .select("id"))
      if (failed) {
        toast.error(`Failed to update birthday: ${failed}`)
      } else {
        toast.success("Birthday updated")
        setEditing(false)
        onSaved()
      }
    } else if (event.kind === "anniversary" && event.anniversaryId) {
      const failed = writeError(await supabase
        .from("wedding_anniversaries")
        .update({ anniversary_month: month, anniversary_day: day } as never)
        .eq("id", event.anniversaryId)
        .select("id"))
      if (failed) {
        toast.error(`Failed to update anniversary: ${failed}`)
      } else {
        toast.success("Anniversary updated")
        setEditing(false)
        onSaved()
      }
    }
    setSaving(false)
  }

  if (!editing) {
    return (
      <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
        <Pencil className="size-3.5" />
        Edit Date
      </Button>
    )
  }

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Change date:</p>
      <div className="flex items-center gap-2">
        <Select value={String(month)} onValueChange={(v) => { setMonth(Number(v)); if (day > daysInMonth(Number(v))) setDay(daysInMonth(Number(v))) }}>
          <SelectTrigger className="h-8 text-xs w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((m, i) => (
              <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(day)} onValueChange={(v) => setDay(Number(v))}>
          <SelectTrigger className="h-8 text-xs w-16">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: maxDay }, (_, i) => (
              <SelectItem key={i + 1} value={String(i + 1)}>{i + 1}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" className="h-7 text-xs" onClick={save} disabled={!changed || saving}>
          {saving ? <Loader2 className="size-3 animate-spin" /> : "Save"}
        </Button>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setEditing(false); setMonth(currentMonth); setDay(currentDay) }}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

// ── Break Manager (for recurring events) ────────────────────────────────────

interface BreakRecord {
  id: string
  start_date: string
  end_date: string
  message: string | null
  location_id: string | null
}

function BreakManager({ eventId, eventDate, onBreakChanged }: { eventId: string; eventDate: Date; onBreakChanged?: () => void }) {
  const [breaks, setBreaks] = useState<BreakRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [editingBreakId, setEditingBreakId] = useState<string | null>(null)
  const [editMessage, setEditMessage] = useState("")

  useEffect(() => {
    loadBreaks()
  }, [eventId])

  async function loadBreaks() {
    setLoading(true)
    const supabase = createClient()
    const { data } = await supabase
      .from("event_breaks")
      .select("id, start_date, end_date, message, location_id")
      .eq("event_id", eventId)
      .order("start_date", { ascending: true })
      .returns<BreakRecord[]>()
    setBreaks(data ?? [])
    setLoading(false)
  }

  async function handleSaveBreak() {
    if (!startDate || !endDate) { toast.error("Start and end dates are required"); return }
    if (endDate < startDate) { toast.error("End date must be after start date"); return }
    setSaving(true)
    const supabase = createClient()
    const { error } = await supabase.from("event_breaks").insert({
      event_id: eventId,
      start_date: startDate,
      end_date: endDate,
      message: message.trim() || null,
      location_id: null,
    } as never)
    if (error) {
      toast.error(`Failed: ${error.message}`)
    } else {
      toast.success("Break scheduled")
      setShowForm(false)
      setStartDate("")
      setEndDate("")
      setMessage("")
      loadBreaks()
      onBreakChanged?.()
    }
    setSaving(false)
  }

  async function handleDeleteBreak(id: string) {
    const breakToDelete = breaks.find((b) => b.id === id)
    if (!breakToDelete) return

    const dateRange = `${format(new Date(breakToDelete.start_date + "T00:00:00"), "MMM d, yyyy")} → ${format(new Date(breakToDelete.end_date + "T00:00:00"), "MMM d, yyyy")}`
    const confirmMessage = `Delete this break?\n\n${dateRange}${breakToDelete.message ? `\n"${breakToDelete.message}"` : ""}`

    if (!confirm(confirmMessage)) return

    const supabase = createClient()
    const failed = writeError(await supabase.from("event_breaks").delete().eq("id", id).select("id"))
    if (failed) {
      toast.error(`Failed: ${failed}`)
    } else {
      toast.success("Break removed")
      setBreaks((prev) => prev.filter((b) => b.id !== id))
      onBreakChanged?.()
    }
  }

  function startEditBreak(brk: BreakRecord) {
    setEditingBreakId(brk.id)
    setEditMessage(brk.message || "")
  }

  function cancelEditBreak() {
    setEditingBreakId(null)
    setEditMessage("")
  }

  async function saveEditBreak(id: string) {
    setSaving(true)
    const supabase = createClient()
    const failed = writeError(await supabase
      .from("event_breaks")
      .update({ message: editMessage.trim() || null } as never)
      .eq("id", id)
      .select("id"))

    if (failed) {
      toast.error(`Failed: ${failed}`)
    } else {
      toast.success("Break message updated")
      setBreaks((prev) => prev.map((b) => (b.id === id ? { ...b, message: editMessage.trim() || null } : b)))
      setEditingBreakId(null)
      setEditMessage("")
      onBreakChanged?.()
    }
    setSaving(false)
  }

  const [showPastBreaks, setShowPastBreaks] = useState(false)

  if (loading) return null

  const clickedDate = format(eventDate, "yyyy-MM-dd")
  const today = format(new Date(), "yyyy-MM-dd")

  // Categorize breaks relative to the CLICKED DATE (not today)
  // This way when viewing future dates, you only see relevant breaks
  const activeOnClickedDate = breaks.filter((b) => b.start_date <= clickedDate && b.end_date >= clickedDate)
  const upcomingFromClickedDate = breaks.filter((b) => b.start_date > clickedDate)
  const pastBeforeClickedDate = breaks.filter((b) => b.end_date < clickedDate)

  // By default, show breaks that are relevant to the clicked date
  const visibleBreaks = showPastBreaks ? breaks : [...activeOnClickedDate, ...upcomingFromClickedDate]

  // Only show the breaks section if there are relevant breaks
  const showBreaksSection = activeOnClickedDate.length > 0 || upcomingFromClickedDate.length > 0 || (pastBeforeClickedDate.length > 0 && showPastBreaks)

  // Helper to determine break status relative to TODAY (for badge coloring)
  const getBreakStatus = (brk: typeof breaks[0]) => {
    if (brk.start_date <= today && brk.end_date >= today) return "active"
    if (brk.start_date > today) return "upcoming"
    return "past"
  }

  const statusColors = {
    active: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
    upcoming: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
    past: "bg-gray-100 text-gray-600 dark:bg-gray-900/30 dark:text-gray-400",
  }

  const statusLabels = {
    active: "Active",
    upcoming: "Upcoming",
    past: "Past",
  }

  return (
    <div className="space-y-2">
      {showBreaksSection && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 space-y-2 dark:border-amber-800 dark:bg-amber-950/20">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              Scheduled Breaks
              {clickedDate !== today && (
                <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                  (viewing {format(new Date(clickedDate + "T00:00:00"), "MMM d")})
                </span>
              )}
            </p>
            {pastBeforeClickedDate.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPastBreaks(!showPastBreaks)}
                className="text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                aria-expanded={showPastBreaks}
                aria-label={showPastBreaks ? "Hide past breaks" : `Show past breaks (${pastBeforeClickedDate.length})`}
              >
                {showPastBreaks ? "Hide past" : `Show past (${pastBeforeClickedDate.length})`}
              </button>
            )}
          </div>
          {visibleBreaks.map((brk) => {
            const status = getBreakStatus(brk)
            const isEditing = editingBreakId === brk.id

            return (
              <div key={brk.id} className="flex items-start justify-between gap-2">
                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge className={`text-[10px] px-1.5 py-0 ${statusColors[status]}`}>
                      {statusLabels[status]}
                    </Badge>
                    {isEditing ? (
                      <div className="flex items-center gap-1 flex-1">
                        <Input
                          value={editMessage}
                          onChange={(e) => setEditMessage(e.target.value)}
                          placeholder="Break message (optional)"
                          className="h-6 text-xs"
                          disabled={saving}
                        />
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => saveEditBreak(brk.id)}
                          disabled={saving}
                          title="Save"
                        >
                          <Check className="size-3.5 text-green-600" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={cancelEditBreak}
                          disabled={saving}
                          title="Cancel"
                        >
                          <X className="size-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-foreground">
                        {brk.message || <span className="italic text-muted-foreground">No message</span>}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium">
                      {format(new Date(brk.start_date + "T00:00:00"), "MMM d")}
                    </span>
                    <span className="mx-1">→</span>
                    <span className="font-semibold text-foreground">
                      {format(new Date(brk.end_date + "T00:00:00"), "MMM d, yyyy")}
                    </span>
                  </div>
                </div>
                {!isEditing && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => startEditBreak(brk)}
                      title="Edit message"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => handleDeleteBreak(brk.id)}
                      title="Remove break"
                    >
                      <X className="size-3.5 text-red-500" />
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {showForm ? (
        <div className="rounded-lg border p-3 space-y-3">
          <p className="text-xs font-medium text-muted-foreground">Schedule a Break</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-8 text-sm" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Message (optional)</Label>
            <Input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g., Summer break"
              className="h-8 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" className="h-7 text-xs" onClick={handleSaveBreak} disabled={saving}>
              {saving ? <Loader2 className="size-3 animate-spin" /> : "Save Break"}
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
          <PauseCircle className="size-3.5" />
          Schedule Break
        </Button>
      )}
    </div>
  )
}

export function EventDetailDialog({
  event,
  open,
  onOpenChange,
  onEdit,
  onEditInstance,
  onDelete,
  onCancelInstance,
  onRestoreInstance,
  onViewDispatchEmail,
  onDateUpdated,
}: EventDetailDialogProps) {
  if (!event) return null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="overflow-y-auto">
        <SheetHeader>
          <div className="flex items-center gap-2">
            {event.kind === "birthday" && (
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/40">
                <Cake className="size-4 text-purple-600 dark:text-purple-400" />
              </div>
            )}
            {event.kind === "anniversary" && (
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/40">
                <Heart className="size-4 text-amber-600 dark:text-amber-400" />
              </div>
            )}
            {event.kind === "event" && (
              <div
                className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: `${event.color}20` }}
              >
                <CalendarDays
                  className="size-4"
                  style={{ color: event.color }}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <SheetTitle>{event.title}</SheetTitle>
            </div>
          </div>
          {event.kind === "event" && event.eventTypeName && (
            <div className="mt-1">
              <Badge variant="secondary">{event.eventTypeName}</Badge>
              {event.isOnBreak && event.status !== "cancelled" ? (
                <span
                  className={`ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusColors.on_break}`}
                >
                  On Break
                </span>
              ) : event.status && (
                <span
                  className={`ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[event.status] ?? ""}`}
                >
                  {statusLabel(event.status)}
                </span>
              )}
            </div>
          )}
        </SheetHeader>

        <div className="space-y-3 px-4">
          {/* Break message banner */}
          {event.isOnBreak && event.breakMessage && event.status !== "cancelled" && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm italic text-orange-800 dark:border-orange-800/40 dark:bg-orange-900/20 dark:text-orange-300">
              {event.breakMessage}
            </div>
          )}

          {/* Date */}
          <div className="flex items-start gap-3 text-sm">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>{format(event.date, "EEEE, MMMM d, yyyy")}</span>
          </div>

          {/* Time */}
          {event.time && (
            <div className="flex items-start gap-3 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{event.time}</span>
            </div>
          )}

          {/* Host family */}
          {event.hostFamily && (
            <div className="flex items-start gap-3 text-sm">
              <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="font-medium">
                  Host: {event.hostFamily.name}
                </span>
                {event.hostFamily.address && (
                  <p className="mt-0.5 text-muted-foreground">
                    {event.hostFamily.address}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Location override (only shown when host has no address) */}
          {event.location && !event.hostFamily?.address && (
            <div className="flex items-start gap-3 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{event.location}</span>
            </div>
          )}

          {/* Zoom link */}
          {event.zoomLink && (
            <div className="flex items-start gap-3 text-sm">
              <Video className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <a
                href={event.zoomLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2 hover:text-primary/80"
              >
                Join via Zoom
              </a>
            </div>
          )}

          {/* Description */}
          {event.description && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
              {event.description}
            </div>
          )}

          {/* Info sections from event type */}
          {event.infoSections && event.infoSections.length > 0 && (
            <div className="space-y-2">
              {event.infoSections.map((section, si) => (
                <div
                  key={si}
                  className="rounded-lg border p-3 space-y-1.5"
                  style={section.color ? { borderColor: section.color + "40", backgroundColor: section.color + "08" } : undefined}
                >
                  <p className="text-sm font-medium">
                    {section.emoji && <span className="mr-1.5">{section.emoji}</span>}
                    {section.title}
                  </p>
                  {section.entries.filter((e) => e.label || e.name).map((entry, ei) => (
                    <div key={ei} className="flex text-sm gap-2">
                      {entry.label && <span className="text-muted-foreground shrink-0">{entry.label}:</span>}
                      <span>{entry.name}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* Notes */}
          {event.notes && (
            <div className="flex items-start gap-3 text-sm">
              <StickyNote className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">{event.notes}</span>
            </div>
          )}

          {/* Break management for recurring events */}
          {event.kind === "event" && event.eventId && event.recurrenceRule && (
            <BreakManager eventId={event.eventId} eventDate={event.date} onBreakChanged={onDateUpdated} />
          )}

          {/* Birthday-specific info */}
          {event.kind === "birthday" && (
            <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 dark:border-purple-800 dark:bg-purple-950/30">
              <p className="text-sm font-medium text-purple-900 dark:text-purple-200">
                Birthday Celebration
              </p>
              <p className="mt-0.5 text-sm text-purple-700 dark:text-purple-300">
                {event.title} - {format(event.date, "MMMM d")}
              </p>
              {event.memberId && (
                <DateEditInline event={event} onSaved={() => onDateUpdated?.()} />
              )}
            </div>
          )}

          {/* Anniversary-specific info */}
          {event.kind === "anniversary" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
              <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                Wedding Anniversary
              </p>
              <p className="mt-0.5 text-sm text-amber-700 dark:text-amber-300">
                {event.title} - {format(event.date, "MMMM d")}
              </p>
              {event.anniversaryId && (
                <DateEditInline event={event} onSaved={() => onDateUpdated?.()} />
              )}
            </div>
          )}
        </div>

        {/* Directly under the details, not at the foot of the page */}
        <SheetFooter className="mt-0 flex-row flex-wrap gap-2 border-t">
          {event.kind === "event" && event.eventId && (
            <>
              {event.status === "cancelled" && event.instanceId ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onRestoreInstance?.(event)}
                >
                  <RotateCcw className="size-3.5" />
                  Restore
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => onDelete?.(event)}
                  className="order-last sm:ml-auto"
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              )}
              {event.status !== "cancelled" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCancelInstance?.(event)}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  <Ban className="size-3.5" />
                  {event.recurrenceRule ? "Cancel This Week" : "Cancel Event"}
                </Button>
              )}
              {event.status !== "cancelled" && !templateRegistry.has(event.commType ?? "") && event.eventId && (
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={createEmailHref({ eventId: event.eventId, date: format(event.date, "yyyy-MM-dd") })} />}
                >
                  <Mail className="size-3.5" />
                  Create email
                </Button>
              )}
              {event.status !== "cancelled" && templateRegistry.has(event.commType ?? "") && (
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={`/dashboard?card=${event.commType}`} />}
                >
                  <Mail className="size-3.5" />
                  Compose
                </Button>
              )}
              {event.status !== "cancelled" && event.recurrenceRule && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onEditInstance?.(event)}
                >
                  <Pencil className="size-3.5" />
                  Edit Date
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEdit?.(event)}
              >
                <CalendarDays className="size-3.5" />
                {event.recurrenceRule ? "Edit Series" : "Edit"}
              </Button>
            </>
          )}
          {event.kind === "birthday" && event.memberId && (
            <Button
              variant="outline"
              size="sm"
              render={<Link href={`/members/${event.memberId}`} />}
            >
              <ExternalLink className="size-3.5" />
              View Member
            </Button>
          )}
          {event.kind === "dispatch" && event.dispatchStatus === "sent" && onViewDispatchEmail && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onViewDispatchEmail(event)}
            >
              <Eye className="size-3.5" />
              View Email
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
