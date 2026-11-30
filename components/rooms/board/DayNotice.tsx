"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Repeat, UserRound } from "lucide-react";
import type { DayView } from "@/lib/rooms/day";
import { cn } from "@/lib/utils";

interface Props {
  weekSet: boolean;
  day: DayView;
  canManage: boolean;
  filtered: boolean;
  failed: boolean;
  onRetry: () => void;
  children: ReactNode;
}

const NOTE = "rounded-2xl border border-dashed border-neutral-300 bg-white/60 px-4 py-8 text-center text-sm text-neutral-600";

/** The grid, or the one sentence that explains why there is none (no week, no school, no match, error). */
export function DayNotice({ weekSet, day, canManage, filtered, failed, onRetry, children }: Props) {
  const t = useTranslations("rooms");
  if (failed) {
    return (
      <div role="alert" className={cn(NOTE, "border-red-200 text-red-800")}>
        <p>{t("board.loadFailed")}</p>
        <button type="button" onClick={onRetry} className="mt-2 rounded-lg px-3 py-1.5 font-semibold text-red-800 underline underline-offset-2 hover:bg-red-50">
          {t("board.retry")}
        </button>
      </div>
    );
  }
  if (!weekSet) return <p className={NOTE}>{canManage ? `${t("noWeek")} ${t("noWeekManage")}` : t("noWeek")}</p>;
  if (day.periods.length === 0) return <p className={NOTE}>{t("noSchoolDay")}</p>;
  if (day.rooms.length === 0) return <p className={NOTE}>{filtered ? t("noMatch") : t("noRooms")}</p>;
  return <>{children}</>;
}

const SWATCH = "grid size-4 place-items-center rounded border";

/** The four states, each with its colour and glyph, so the grid reads without guessing. */
export function Legend() {
  const t = useTranslations("rooms");
  const items = [
    { key: "free", label: t("free"), swatch: "border-dashed border-emerald-400 bg-white", icon: null },
    { key: "weekly", label: t("board.legendWeekly"), swatch: "border-slate-300 bg-slate-100 text-slate-700", icon: Repeat },
    { key: "booked", label: t("booked"), swatch: "border-amber-300 bg-amber-100 text-amber-900", icon: UserRound },
    { key: "mine", label: t("board.legendMine"), swatch: "border-blue-700 bg-blue-600 text-white", icon: Check },
  ];
  return (
    <ul aria-label={t("board.legend")} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
      {items.map(({ key, label, swatch, icon: Icon }) => (
        <li key={key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn(SWATCH, swatch)}>{Icon && <Icon className="size-3" />}</span>
          {label}
        </li>
      ))}
    </ul>
  );
}
