/**
 * Builds a Google Calendar "quick-add" template URL that opens the compose
 * screen with an event pre-filled. No OAuth, no API call — the user just
 * clicks Save in Google's UI.
 *
 * Reference: https://calendar.google.com/calendar/render?action=TEMPLATE
 *
 *   all-day  → dates=YYYYMMDD/YYYYMMDD  (end exclusive: day after last day),
 *              calendar day resolved in Asia/Jerusalem so an event stored as
 *              local midnight does not drift to the previous UTC day.
 *   timed    → dates=YYYYMMDDTHHmmssZ/YYYYMMDDTHHmmssZ (UTC instants) plus
 *              ctz=Asia/Jerusalem so Google renders them in school-local time.
 */

import { addCalendarDays, jerusalemDateString } from "@/lib/datetime";

const TIMEZONE = "Asia/Jerusalem";
const RENDER_BASE = "https://calendar.google.com/calendar/render";

export interface GoogleCalendarEvent {
  title: string;
  start: Date;
  end: Date;
  description?: string;
  location?: string;
  allDay: boolean;
}

export function buildGoogleCalendarUrl(event: GoogleCalendarEvent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
  });

  if (event.allDay) {
    const start = jerusalemDateString(event.start);
    const end = addCalendarDays(jerusalemDateString(event.end), 1);
    params.set("dates", `${start}/${end}`.replace(/-/g, ""));
  } else {
    params.set("dates", `${utcCompact(event.start)}/${utcCompact(event.end)}`);
    params.set("ctz", TIMEZONE);
  }

  if (event.description) params.set("details", event.description);
  if (event.location) params.set("location", event.location);

  return `${RENDER_BASE}?${params.toString()}`;
}

/** "YYYYMMDDTHHmmssZ" from a Date's UTC instant. */
function utcCompact(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}
