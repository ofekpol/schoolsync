"use client";

import type { Ref } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import type { BookSeriesResult } from "@/lib/rooms/series";
import { SeriesResult } from "./SeriesResult";

/** A booking that was saved: what was booked, and for a weekly repeat which dates were not. */
export interface BookingOutcome {
  text: string;
  detail?: string;
  series?: Pick<BookSeriesResult, "booked" | "skipped">;
}

interface Props {
  ref?: Ref<HTMLDivElement>;
  outcome: BookingOutcome;
  onDismiss: () => void;
}

/** Stays until dismissed, so skipped dates can be read. Focus it when it appears. */
export function BookingNotice({ ref, outcome, onDismiss }: Props) {
  const t = useTranslations("rooms");
  return (
    <div ref={ref} tabIndex={-1} role="status"
      className="flex scroll-mt-4 items-start gap-2.5 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 outline-none ring-1 ring-inset ring-emerald-200">
      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 grow space-y-1">
        <p className="font-semibold">{outcome.text}</p>
        {outcome.detail && <p>{outcome.detail}</p>}
        {outcome.series && <SeriesResult booked={outcome.series.booked} skipped={outcome.series.skipped} />}
      </div>
      <button type="button" onClick={onDismiss} aria-label={t("dismiss")}
        className="-me-1 -mt-0.5 grid size-7 shrink-0 place-items-center rounded-md hover:bg-emerald-100">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
