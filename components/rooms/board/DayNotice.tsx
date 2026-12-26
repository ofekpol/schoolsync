"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Repeat, UserRound } from "lucide-react";
import type { DayView } from "@/lib/rooms/day";
import { cn } from "@/lib/utils";
import { useShortDate } from "../error-text";

interface Props {
  weekSet: boolean;
  day: DayView;
  canManage: boolean;
  filtered: boolean;
  failed: boolean;
  onRetry: () => void;
  /** Set when the date is past the school year: when that ends, to say so. */
  yearEnded: string | null;
  /** The next day the school meets, when there is one to move to. */
  onNextDay: (() => void) | null;
  onToday: () => void;
  onClearFilters: () => void;
  children: ReactNode;
}

const NOTE = "rounded-2xl border border-dashed border-neutral-300 bg-white/60 px-4 py-8 text-center text-sm text-neutral-600";

/** The grid, or the one sentence that explains why there is none (no week, no school, no match, error). */
export function DayNotice({ weekSet, day, canManage, filtered, failed, onRetry, yearEnded, onNextDay, onToday, onClearFilters, children }: Props) {
  const t = useTranslations("rooms");
  const shortDate = useShortDate();
  if (yearEnded) return <Note text={t("board.noDayAfterYear", { date: shortDate(yearEnded) })} action={t("today")} onAction={onToday} />;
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
  if (day.periods.length === 0) return <Note text={t("noSchoolDay")} action={t("board.goNextDay")} onAction={onNextDay} />;
  if (day.rooms.length === 0) {
    return <Note text={filtered ? t("noMatch") : t("noRooms")} action={t("clear")} onAction={filtered ? onClearFilters : null} />;
  }
  return <>{children}</>;
}

/** Why there is no grid, and the way on when there is one. */
function Note({ text, action, onAction }: { text: string; action: string; onAction: (() => void) | null }) {
  return (
    <div className={NOTE}>
      <p>{text}</p>
      {onAction && (
        <button type="button" onClick={onAction} className="mt-2 h-10 rounded-lg px-3 font-semibold text-blue-700 hover:bg-blue-50">
          {action}
        </button>
      )}
    </div>
  );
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
