"use client";

import type { Route } from "next";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { RoomsErrorDetails } from "@/lib/rooms/errors";
import { useDayName } from "./day-names";
import { useRoomsErrorText, useShortDate } from "./error-text";

export interface ApiFailure {
  error: string;
  details?: RoomsErrorDetails;
}

interface Blocker {
  text: string;
  href: string;
}

const slotHref = (roomId: string, day: number, period: number) => `/rooms/manage?tab=slots&room=${roomId}&cell=${day}-${period}`;
const dayHref = (roomId: string, date: string) => `/rooms?date=${date}&room=${roomId}`;

/** What blocks the change, each with where to deal with it; null when the error has no such list. */
function useBlockers({ error, details }: ApiFailure, roomId?: string): { title: string; list: Blocker[]; more: number } | null {
  const t = useTranslations("rooms");
  const dayName = useDayName(useLocale());
  const shortDate = useShortDate();
  const weeklyAt = (day: number, period: number) => t("blockerAt", { day: dayName(day), period });

  if (error === "period_in_use" && details && "blockers" in details) {
    const list = details.blockers.map((b) =>
      b.date
        ? {
            text: t("blockerBooking", { when: t("blockerOnDate", { date: shortDate(b.date), period: b.period }), room: b.room }),
            href: dayHref(b.roomId, b.date),
          }
        : { text: t("blockerWeekly", { when: weeklyAt(b.day, b.period), room: b.room, label: b.label ?? "" }), href: slotHref(b.roomId, b.day, b.period) },
    );
    return { title: t("errors.periodInUse"), list, more: details.more };
  }
  if (error === "room_in_use" && roomId && details && "weekly" in details) {
    const weekly = details.weekly.map((w) => ({
      text: t("blockerWeeklyShort", { when: weeklyAt(w.day, w.period), label: w.label }),
      href: slotHref(roomId, w.day, w.period),
    }));
    const bookings = details.bookings.map((b) => ({
      text: t("blockerBookingBy", {
        name: b.name, date: shortDate(b.date), periods: t("periodRange", { first: b.first, last: b.last, count: b.last - b.first + 1 }),
      }),
      href: dayHref(roomId, b.date),
    }));
    return { title: t("errors.roomInUse"), list: [...weekly, ...bookings], more: details.more };
  }
  return null;
}

/** A refused change: one sentence, or a short list of what blocks it. Links open a new tab, so nothing unsaved is lost. */
export function ErrorNotice({ id, failure, roomId }: { id?: string; failure: ApiFailure; roomId?: string }) {
  const t = useTranslations("rooms");
  const errorText = useRoomsErrorText();
  const blockers = useBlockers(failure, roomId);
  if (!blockers) return <p id={id} role="alert" className="text-sm text-red-700">{errorText(failure.error, failure.details)}</p>;
  return (
    <div id={id} role="alert" className="space-y-1 rounded-lg bg-red-50 p-3 text-sm text-red-900">
      <p className="font-medium">{blockers.title}</p>
      <ul className="list-disc ps-5">
        {blockers.list.map(({ text, href }) => (
          <li key={text}>
            <Link href={href as Route} target="_blank" className="underline underline-offset-2 hover:no-underline">{text}</Link>
          </li>
        ))}
        {blockers.more > 0 && <li>{t("moreBlockers", { count: blockers.more })}</li>}
      </ul>
    </div>
  );
}
