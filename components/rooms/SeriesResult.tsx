"use client";

import { useTranslations } from "next-intl";
import type { SkipReason } from "@/lib/rooms/series";
import { useShortDate } from "./error-text";

interface SeriesResultProps {
  booked: string[];
  skipped: { date: string; reason: SkipReason }[];
}

/** After booking a series: how many dates were booked, and each date that was not, with why. */
export function SeriesResult({ booked, skipped }: SeriesResultProps) {
  const t = useTranslations("rooms");
  const shortDate = useShortDate();
  return (
    <div className="space-y-1 rounded-lg bg-emerald-50 p-2.5 text-sm text-emerald-900" role="status">
      <p className="font-medium">{t("seriesBooked", { count: booked.length })}</p>
      {skipped.length > 0 && (
        <>
          <p className="text-amber-900">{t("seriesSkipped", { count: skipped.length })}</p>
          <ul className="list-disc ps-5 text-amber-900">
            {skipped.map(({ date, reason }) => (
              <li key={date}>{`${shortDate(date)} — ${t(`skip.${reason}`)}`}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
