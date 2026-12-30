// Content of a one-off email: its shape, how it is filled from a template,
// and how it becomes HTML. Shared by the Emails page and its editor.

import {
  buildCustomCard,
  buildStyleContext,
  extractCommonCardData,
  pastelBoxHtml,
  type TemplateStyleSettings,
} from "@/lib/email/card-builder"
import { buildSmartSectionsHtml, type SmartSectionContext } from "@/lib/email/smart-section-builder"
import { isSmartSection, type VisualConfig } from "@/lib/email/visual-config-types"
import type { BaseFormData, FlyerSectionItem } from "@/components/dashboard/communication-edit-forms"

export interface EmailContent extends BaseFormData {
  title: string
  subtitle: string
  emoji: string
  body: string
  bodyHtml?: string
  bodyBgColor?: string
  bodyTextColor?: string
  flyerSections: FlyerSectionItem[]
}

const str = (v: unknown): string => (typeof v === "string" ? v : "")
const optional = (v: unknown): string | undefined => str(v) || undefined
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

/**
 * Build email content from a template body (or from previously saved content).
 * Every field is carried over, so nothing designed in Templates gets dropped.
 */
export function contentFromTemplate(source: Record<string, unknown>, fallbackTitle = ""): EmailContent {
  return {
    title: str(source.title) || fallbackTitle,
    subtitle: str(source.subtitle),
    emoji: str(source.emoji) || "📋",
    bannerImageUrl: optional(source.bannerImageUrl),
    body: str(source.body),
    bodyHtml: optional(source.bodyHtml),
    bodyBgColor: optional(source.bodyBgColor),
    bodyTextColor: optional(source.bodyTextColor),
    message: str(source.message),
    messageBgColor: optional(source.messageBgColor),
    messageTextColor: optional(source.messageTextColor),
    headerTitle: str(source.headerTitle),
    headerTitleColor: optional(source.headerTitleColor),
    headerSubtitle: str(source.headerSubtitle),
    headerSubtitleColor: optional(source.headerSubtitleColor),
    headerEmoji: str(source.headerEmoji),
    primaryColor: str(source.primaryColor),
    footerVerse: str(source.footerVerse),
    footerVerseBgColor: optional(source.footerVerseBgColor),
    footerVerseTextColor: optional(source.footerVerseTextColor),
    resourceLinks: list(source.resourceLinks),
    customSections: list(source.customSections),
    flyerSections: list(source.flyerSections),
  }
}

export function enabledSmartSections(visualConfig: VisualConfig | null | undefined) {
  return visualConfig?.sections.filter((s) => s.enabled && isSmartSection(s.type)) ?? []
}

export function buildEmailHtml(
  content: EmailContent,
  styleSettings?: TemplateStyleSettings,
  visualConfig?: VisualConfig | null,
  ctx?: SmartSectionContext | null
): string {
  const style = buildStyleContext(styleSettings)
  const bodyColor = content.bodyTextColor || "#374151"

  const smartSections = enabledSmartSections(visualConfig)
  const smartHtml = ctx && smartSections.length > 0
    ? buildSmartSectionsHtml(smartSections, {
        ...ctx,
        eventTitle: content.title || "Event",
        primaryColor: content.primaryColor || null,
        style,
      })
    : ""

  // Rich HTML is already styled; plain text gets the pastel box.
  const plainBody = content.body
    ? pastelBoxHtml(
        `<p style="margin:0;font-size:${style.sizes.body}px;line-height:1.6;white-space:pre-wrap;color:${bodyColor}">${content.body}</p>`,
        content.bodyBgColor,
        undefined,
        style.customPastels
      )
    : ""

  return buildCustomCard(
    {
      ...extractCommonCardData(content),
      title: content.title || "Announcement",
      subtitle: content.subtitle || undefined,
      emoji: content.emoji || undefined,
      bannerImageUrl: content.bannerImageUrl || undefined,
      bodyHtml: (content.bodyHtml || plainBody) + smartHtml,
      flyerSections: content.flyerSections
        .filter((s) => s.imageUrl)
        .map((s) => ({
          imageUrl: s.imageUrl,
          caption: s.caption || undefined,
          captionBgColor: s.captionBgColor || undefined,
          resourceLinks: (s.resourceLinks ?? []).filter((l) => l.url),
        })),
    },
    style
  )
}
