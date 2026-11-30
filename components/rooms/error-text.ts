"use client";

import { useLocale, useTranslations } from "next-intl";
import type { RoomsErrorDetails } from "@/lib/rooms/errors";
import { useDayName } from "./day-names";

/** "6 בדצמבר" for a YYYY-MM-DD date (no timezone shift). */
export function useShortDate(): (date: string) => string {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  return (date: string) => format.format(new Date(`${date}T00:00:00Z`));
}

/** An API error as a sentence; `period_in_use` and `room_in_use` name what blocks the change. */
export function useRoomsErrorText(): (error: string, details?: RoomsErrorDetails) => string {
  const t = useTranslations("rooms");
  const dayName = useDayName(useLocale());
  const shortDate = useShortDate();
  const at = (day: number, period: number) => t("blockerAt", { day: dayName(day), period });

  return (error, details) => {
    if (error === "period_in_use" && details && "blockers" in details) {
      const list = details.blockers.map((b) =>
        b.date
          ? t("blockerBooking", { when: t("blockerOnDate", { date: shortDate(b.date), period: b.period }), room: b.room })
          : t("blockerWeekly", { when: at(b.day, b.period), room: b.room, label: b.label ?? "" }),
      );
      return t("errors.periodInUseList", { list: list.join("; ") });
    }
    if (error === "room_in_use" && details && "weekly" in details) {
      const list = [
        ...details.weekly.map((w) => t("blockerWeeklyShort", { when: at(w.day, w.period), label: w.label })),
        ...details.bookings.map((b) =>
          t("blockerBookingBy", {
            name: b.name,
            date: shortDate(b.date),
            periods: t("periodRange", { first: b.first, last: b.last, count: b.last - b.first + 1 }),
          }),
        ),
      ];
      return t("errors.roomInUseList", { list: list.join("; ") });
    }
    return t(`errors.${error}`);
  };
}
