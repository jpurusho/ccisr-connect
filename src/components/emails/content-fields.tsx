"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  CardStyleFields,
  CustomSectionsEditor,
  FlyerSectionsEditor,
  PastelColorPicker,
  ResourceLinksEditor,
} from "@/components/dashboard/communication-edit-forms"
import { VerseLookup } from "@/components/shared/verse-lookup"
import { PASTEL_BORDER_MAP } from "@/lib/email/card-builder"
import type { EmailContent } from "@/lib/emails/content"

const tint = (color?: string) =>
  color
    ? { backgroundColor: color, borderColor: PASTEL_BORDER_MAP[color], color: "#1E293B" }
    : undefined

export function EmailContentFields({
  content,
  onChange,
}: {
  content: EmailContent
  onChange: (partial: Partial<EmailContent>) => void
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="em-title">Heading</Label>
        <Input id="em-title" value={content.title} onChange={(e) => onChange({ title: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="em-subtitle">Subtitle</Label>
        <Input id="em-subtitle" value={content.subtitle} onChange={(e) => onChange({ subtitle: e.target.value })} />
      </div>

      {/* Flyers come first: many announcements are just a picture and a line. */}
      <FlyerSectionsEditor sections={content.flyerSections} onChange={(flyerSections) => onChange({ flyerSections })} />

      {content.bodyHtml ? (
        <div className="space-y-1.5">
          <Label htmlFor="em-bodyhtml">Message (formatted HTML)</Label>
          <Textarea
            id="em-bodyhtml"
            value={content.bodyHtml}
            onChange={(e) => onChange({ bodyHtml: e.target.value })}
            className="min-h-32 font-mono text-xs"
          />
          <p className="text-xs text-muted-foreground">
            This template uses formatted HTML. Clear the box to type a plain message instead.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="em-body">Message</Label>
          <Textarea
            id="em-body"
            value={content.body}
            onChange={(e) => onChange({ body: e.target.value })}
            className="min-h-32"
            placeholder="Write your message..."
            style={tint(content.bodyBgColor)}
          />
          <PastelColorPicker value={content.bodyBgColor} onChange={(bodyBgColor) => onChange({ bodyBgColor })} />
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="em-footer">Footer verse</Label>
        <Textarea
          id="em-footer"
          value={content.footerVerse}
          onChange={(e) => onChange({ footerVerse: e.target.value })}
          style={tint(content.footerVerseBgColor)}
        />
        <VerseLookup onSelect={(text, ref) => onChange({ footerVerse: `"${text}" — ${ref}` })} />
        <PastelColorPicker value={content.footerVerseBgColor} onChange={(footerVerseBgColor) => onChange({ footerVerseBgColor })} />
      </div>

      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">Design and extras</summary>
        <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="em-emoji">Header emoji</Label>
            <Input id="em-emoji" value={content.emoji} onChange={(e) => onChange({ emoji: e.target.value })} className="w-24 text-center text-2xl" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em-banner">Banner image address</Label>
            <Input id="em-banner" value={content.bannerImageUrl ?? ""} onChange={(e) => onChange({ bannerImageUrl: e.target.value || undefined })} placeholder="https://..." />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="em-color">Theme color</Label>
            <div className="flex items-center gap-2">
              <input id="em-color" type="color" value={content.primaryColor || "#6B7280"} onChange={(e) => onChange({ primaryColor: e.target.value })} className="h-8 w-12 cursor-pointer rounded border p-0.5" />
              <span className="text-sm text-muted-foreground">{content.primaryColor || "Default"}</span>
              {content.primaryColor && (
                <button type="button" className="text-xs text-muted-foreground underline" onClick={() => onChange({ primaryColor: "" })}>Reset</button>
              )}
            </div>
          </div>
          <CustomSectionsEditor sections={content.customSections ?? []} onChange={(customSections) => onChange({ customSections })} />
          <ResourceLinksEditor links={content.resourceLinks} onChange={(resourceLinks) => onChange({ resourceLinks })} />
          <CardStyleFields data={content} onChange={(updated) => onChange({ ...updated })} idPrefix="em" />
        </div>
      </details>
    </div>
  )
}
