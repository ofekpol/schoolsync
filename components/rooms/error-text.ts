"use client";

import { useLocale, useTranslations } from "next-intl";
import type { RoomsErrorDetails } from "@/lib/rooms/errors";

/** "6 בדצמבר" for a YYYY-MM-DD date (no timezone shift). */
export function useShortDate(): (date: string) => string {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  return (date: string) => format.format(new Date(`${date}T00:00:00Z`));
}

/** An API error as a sentence. Errors that list what blocks the change are drawn by `ErrorNotice`. */
export function useRoomsErrorText(): (error: string, details?: RoomsErrorDetails) => string {
  const t = useTranslations("rooms");
  return (error, details) => t(`errors.${error}`, details && "booker" in details ? { name: details.booker } : undefined);
}
