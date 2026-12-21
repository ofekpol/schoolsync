"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { SlotConflict } from "@/lib/rooms/errors";
import { useShortDate } from "./error-text";

/** A weekly booking can clash on every week of the year; the first few say enough. */
const SHOWN = 5;

interface Props {
  conflicts: SlotConflict[];
  busy: boolean;
  onChoose: (action: "cancel" | "keep") => void;
}

/** The bookings a new fixed use would cover: keep them (the use is freed on their dates) or cancel them. */
export function SlotConflicts({ conflicts, busy, onChoose }: Props) {
  const t = useTranslations("rooms");
  const shortDate = useShortDate();
  const count = conflicts.length;
  const ref = useRef<HTMLDivElement>(null);
  // The question opens below the form, often past the bottom of a phone's screen.
  useEffect(() => ref.current?.focus(), [conflicts]);
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-inset ring-amber-300 outline-none">
      <p className="font-semibold">{t("manage.conflictsTitle", { count })}</p>
      <ul className="space-y-0.5">
        {conflicts.slice(0, SHOWN).map(({ groupId, date, first, last, name }) => (
          <li key={groupId}>
            <bdi>{name}</bdi> · {shortDate(date)}, {t("periodRange", { first, last, count: last - first + 1 })}
          </li>
        ))}
        {count > SHOWN && <li>{t("manage.moreConflicts", { count: count - SHOWN })}</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onChoose("keep")}
          className="h-9 rounded-lg border border-amber-400 bg-white px-3 font-medium hover:bg-amber-100 disabled:opacity-50">
          {t("manage.conflictsKeep", { count })}
        </button>
        <button type="button" disabled={busy} onClick={() => onChoose("cancel")}
          className="h-9 rounded-lg px-3 font-medium text-red-800 hover:bg-red-50 disabled:opacity-50">
          {t("manage.conflictsCancel", { count })}
        </button>
      </div>
    </div>
  );
}
