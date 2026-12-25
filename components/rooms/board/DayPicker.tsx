"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addCalendarDays } from "@/lib/datetime";
import { dayOfDate, type Week } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";

interface Props {
  date: string;
  today: string;
  week: Week | null;
  /** The last date that can be booked: later ones can't be picked. */
  yearEnd: string | null;
  onChange: (date: string) => void;
}

/** The days of `date`'s week (Sunday first) the school meets; Sunday–Friday before a week is set up. */
export function schoolDaysOfWeek(date: string, week: Week | null): string[] {
  const sunday = addCalendarDays(date, -dayOfDate(date));
  const meets = (day: number) => (week ? week.days.some((d) => d.day === day && d.periods.length > 0) : day < 6);
  return [0, 1, 2, 3, 4, 5, 6].filter(meets).map((day) => addCalendarDays(sunday, day));
}

/** The school days just before and just after `date` (within two weeks), for prefetching. */
export function adjacentSchoolDays(date: string, week: Week | null): string[] {
  const meets = (d: string) => (week ? week.days.some((w) => w.day === dayOfDate(d) && w.periods.length > 0) : dayOfDate(d) < 6);
  const found: string[] = [];
  for (const step of [-1, 1]) {
    for (let i = 1; i <= 14; i++) {
      const d = addCalendarDays(date, step * i);
      if (meets(d)) {
        found.push(d);
        break;
      }
    }
  }
  return found;
}

const ARROW = "grid size-9 shrink-0 place-items-center rounded-lg text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-95";

/** A date field to jump anywhere, and a way back to today. */
export function DateJump({ date, today, yearEnd, onChange, className }: Omit<Props, "week"> & { className?: string }) {
  const t = useTranslations("rooms");
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <input type="date" value={date} max={yearEnd ?? undefined} aria-label={t("board.pickDate")} required
        onChange={(e) => {
          const value = e.target.value;
          if (/^(19|20)\d\d-\d\d-\d\d$/.test(value)) onChange(value);
        }}
        className="h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm text-neutral-900" />
      {date !== today && (
        <button type="button" onClick={() => onChange(today)}
          className="h-9 rounded-lg px-2.5 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50">
          {t("today")}
        </button>
      )}
    </div>
  );
}

/**
 * Week strip: the school days of the shown week, one tap each, with arrows to the week before and
 * after and a date field to jump anywhere (on a phone it sits with the filters). RTL: the earlier
 * week is on the right.
 */
export function DayPicker({ date, today, week, yearEnd, onChange }: Props) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const days = useMemo(() => schoolDaysOfWeek(date, week), [date, week]);
  const weekday = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }), [locale]);
  const dayNum = useMemo(() => new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" }), [locale]);
  const afterYear = (d: string) => yearEnd !== null && d > yearEnd;
  const nextSunday = addCalendarDays(date, 7 - dayOfDate(date));
  const nextWeek = addCalendarDays(date, 7);
  const fmt = (d: string, f: Intl.DateTimeFormat) => f.format(new Date(`${d}T00:00:00Z`));

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex min-w-0 items-center gap-0.5 max-md:grow">
        <button type="button" onClick={() => onChange(addCalendarDays(date, -7))} aria-label={t("board.prevWeek")} className={ARROW}>
          <ChevronRight aria-hidden="true" className="size-4 ltr:rotate-180" />
        </button>
        <ol className="flex min-w-0 grow gap-1 overflow-x-auto [scrollbar-width:none]">
          {days.map((d) => {
            const selected = d === date;
            return (
              <li key={d} className="max-md:flex-1">
                <button type="button" disabled={afterYear(d)} onClick={() => onChange(d)} aria-pressed={selected}
                  aria-label={`${fmt(d, weekday)} ${fmt(d, dayNum)}${d === today ? `, ${t("today")}` : ""}`}
                  className={cn(
                    "flex w-12 flex-col items-center rounded-lg border px-1 py-1 leading-tight max-md:w-full max-md:px-0 transition-colors active:scale-95 disabled:pointer-events-none disabled:opacity-40",
                    selected ? "border-blue-600 bg-blue-600 text-white shadow-[0_4px_12px_rgb(37_99_235/25%)]" : "border-transparent hover:bg-neutral-100",
                    !selected && d === today && "border-blue-300 text-blue-800",
                  )}>
                  <span className={cn("text-[11px]", selected ? "text-white" : "text-neutral-500")}>{fmt(d, weekday)}</span>
                  <span className="text-sm font-semibold tabular-nums max-md:text-xs">{fmt(d, dayNum)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <button type="button" disabled={afterYear(nextSunday)}
          onClick={() => onChange(yearEnd && nextWeek > yearEnd ? yearEnd : nextWeek)} aria-label={t("board.nextWeek")}
          className={cn(ARROW, "disabled:pointer-events-none disabled:opacity-40")}>
          <ChevronLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
        </button>
      </div>
      <DateJump date={date} today={today} yearEnd={yearEnd} onChange={onChange} className="max-md:hidden" />
    </div>
  );
}
