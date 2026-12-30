import { NextRequest, NextResponse } from "next/server";
import {
  buildBirthdayCard,
  buildAnniversaryCard,
  buildBibleStudyCard,
  buildWomensStudyCard,
  buildPrayerMeetingCard,
  buildBulletinCard,
} from "@/lib/email/card-builder";
import { rateLimitByIp } from "@/lib/rate-limit";
import { ApiError } from "@/lib/api-response";
import { cardPreviewSchema, validateRequest } from "@/lib/validation-schemas";
import type { CardType } from "@/types/api";

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }

export async function GET(request: NextRequest) {
  // Rate limiting: 30 requests per hour per IP
  const rateLimit = rateLimitByIp(request, {
    maxRequests: 30,
    windowMs: 60 * 60 * 1000,
    namespace: "cards-preview",
  })

  if (!rateLimit.allowed) {
    return ApiError.tooManyRequests()
  }

  const { searchParams } = new URL(request.url);

  // Validate input parameters
  const params = {
    type: searchParams.get("type") || "birthday",
    week: searchParams.get("week") || undefined,
    date: searchParams.get("date") || undefined,
    time: searchParams.get("time") || undefined,
    topic: searchParams.get("topic") || undefined,
    host: searchParams.get("host") || undefined,
    address: searchParams.get("address") || undefined,
    phone: searchParams.get("phone") || undefined,
    zoom: searchParams.get("zoom") || undefined,
    signup: searchParams.get("signup") || undefined,
    dinner: searchParams.get("dinner") || undefined,
  }

  const validation = validateRequest(cardPreviewSchema, params)
  if (!validation.success) {
    return ApiError.badRequest(validation.error)
  }

  const { type } = validation.data;

  // Query values end up inside the HTML, so escape them; links must be web addresses
  const text = (key: string) => searchParams.get(key)?.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]) || undefined;
  const link = (key: string) => {
    const value = text(key);
    return value && /^https?:\/\//i.test(value) ? value : undefined;
  };

  let html = "";

  switch (type) {
    case "birthday":
      html = buildBirthdayCard({
        weekLabel: text("week") || "April 27 – May 3",
        birthdays: [
          { name: "Joshua Ravikumar", date: "4/29" },
          { name: "Priyadharsini Kingsly", date: "5/1" },
          { name: "Ramesh Durairaj", date: "5/1" },
        ],
      });
      break;

    case "anniversary":
      html = buildAnniversaryCard({
        weekLabel: text("week") || "April 27 – May 3",
        anniversaries: [
          { husbandName: "Prabin", wifeName: "Divya", date: "4/27", years: 15 },
          { husbandName: "Christudass", wifeName: "Reenie", date: "4/30" },
        ],
      });
      break;

    case "bible_study":
      html = buildBibleStudyCard({
        date: text("date") || "Friday, May 2nd",
        time: text("time") || "7:30 PM",
        topic: text("topic") || "Studying the Book of Acts",
        hostNames: text("host") || "Jerome & Sunitha",
        address: text("address") || "2652 Piccadilly Circle",
        city: "San Ramon, CA 94582",
        phone: text("phone") || "510-676-2224",
      });
      break;

    case "womens_study":
      html = buildWomensStudyCard({
        topic:
          text("topic") ||
          "Building a Relationship with God",
        date: text("date") || "Wednesday, May 7th",
        time: text("time") || "7:00 PM",
        zoomLink: link("zoom") || "https://zoom.us/j/example",
      });
      break;

    case "prayer_meeting":
      html = buildPrayerMeetingCard({
        hostNames: text("host") || "John & Anita",
        address:
          text("address") || "3607 McCormick Ct",
        city: "Dublin, CA 94568",
        phone: text("phone") || "650-766-4669",
        date: text("date") || "Saturday, May 2nd",
        time: text("time") || "6:30 PM",
        dinnerNote:
          text("dinner") || "Dinner provided by the host family",
        signupLink: link("signup") || undefined,
      });
      break;

    case "bulletin":
      html = buildBulletinCard({
        weekLabel:
          text("week") || "Week of April 27 – May 3, 2026",
        birthdays: [
          { name: "Joshua Ravikumar", date: "4/29" },
          { name: "Priyadharsini Kingsly", date: "5/1" },
          { name: "Ramesh Durairaj", date: "5/1" },
        ],
        anniversaries: [
          { names: "Prabin & Divya", date: "4/27" },
          { names: "Christudass & Reenie", date: "4/30" },
        ],
        helpers: [
          { role: "Communion helper for May", name: "Sheela Thangaraj" },
          { role: "Snack helper for May", name: "Tryphena" },
        ],
        events: [
          {
            title: "Women's Bible Study",
            details:
              "Building a Relationship with God — Wednesdays @ 7:00 PM via Zoom",
          },
          {
            title: "San Ramon Bible Study",
            details:
              "Studying the Book of Acts — Friday at 7:30 PM @ Ephraim & Josephine",
          },
        ],
      });
      break;

    default:
      return ApiError.badRequest("Unknown card type");
  }

  const fullHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Card Preview — ${type}</title>
<style>body{margin:0;padding:40px 16px;background:#f1f5f9;min-height:100vh}</style>
</head>
<body>${html}</body>
</html>`;

  return new NextResponse(fullHtml, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
