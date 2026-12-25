"use client";

import { useTranslations } from "next-intl";
import { useShortDate } from "./error-text";
import type { SeriesPreview } from "./use-series-preview";

/** The first skipped dates say enough; a full year of them would bury the form. */
const SHOWN = 6;

/** How many dates a repeat will book, with the ones it will skip struck through. */
export function SeriesPreviewLine({ preview, fallbackCount }: { preview: SeriesPreview | null; fallbackCount: number }) {
  const t = useTranslations("rooms");
  const shortDate = useShortDate();
  const skipped = preview?.skipped ?? [];
  const total = preview ? preview.booked.length + skipped.length : fallbackCount;
  return (
    <div className="space-y-1.5 text-sm" aria-live="polite">
      <p className="font-medium text-neutral-800">
        {skipped.length > 0 ? t("datesOf", { count: preview!.booked.length, total }) : t("dates", { count: total })}
      </p>
      {skipped.length > 0 && (
        <ul className="flex flex-wrap gap-1 text-xs text-amber-950">
          {skipped.slice(0, SHOWN).map(({ date, reason }) => (
            <li key={date} className="rounded-full bg-amber-50 px-2 py-0.5 ring-1 ring-inset ring-amber-200">
              <s>{shortDate(date)}</s> {t(`skip.${reason}`)}
            </li>
          ))}
          {skipped.length > SHOWN && <li className="px-1 py-0.5">{t("moreBlockers", { count: skipped.length - SHOWN })}</li>}
        </ul>
      )}
    </div>
  );
}
