"use client";

import { useLocale, useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import type { DayGroup } from "@/lib/rooms/week-groups";
import { MAX_PERIODS_PER_DAY, hhmm, minutesOf, type WeekPeriod } from "@/lib/rooms/week-schema";
import { useDayName } from "./day-names";
import { TimeField24 } from "./TimeField24";

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const NEW_PERIOD_MINUTES = 45;
const BREAK_MINUTES = 5;
const TIME =
  "h-9 w-16 rounded-lg border border-neutral-300 bg-white text-center text-sm tabular-nums transition-colors " +
  "hover:border-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 " +
  "aria-invalid:border-red-600 aria-invalid:bg-red-50";

/** A period is wrong when it ends before it starts, or starts before the previous one ends. */
export function badPeriod(periods: WeekPeriod[], index: number): boolean {
  const p = periods[index];
  if (!p.start || !p.end || p.start >= p.end) return true;
  return index > 0 && p.start < periods[index - 1].end;
}

function nextPeriod(periods: WeekPeriod[]): WeekPeriod {
  const last = periods.at(-1);
  const start = last ? minutesOf(last.end) + BREAK_MINUTES : 8 * 60;
  return { period: periods.length + 1, start: hhmm(start), end: hhmm(Math.min(start + NEW_PERIOD_MINUTES, 23 * 60 + 59)) };
}

interface Props {
  group: DayGroup;
  /** Accessible name of the day choice ("ימי לימוד"). */
  daysLabel: string;
  onToggleDay: (day: number) => void;
  onPeriods: (periods: WeekPeriod[]) => void;
}

/** One timetable: which days it applies to, and its numbered periods. */
export function GroupEditor({ group: { days, periods }, daysLabel, onToggleDay, onPeriods }: Props) {
  const t = useTranslations("rooms");
  const dayName = useDayName(useLocale());
  const names = days.map(dayName).join(", ");
  const setTime = (index: number, field: "start" | "end", value: string) =>
    onPeriods(periods.map((p, i) => (i === index ? { ...p, [field]: value } : p)));

  return (
    <div className="space-y-4">
      <DayChips days={days} label={daysLabel} onToggle={onToggleDay} />
      <div aria-hidden="true" className="-mb-2 flex w-fit items-center gap-1 text-xs text-neutral-600">
        <span className="w-8" />
        <span dir="ltr" className="flex items-center gap-0.5 *:w-16 *:text-center">
          <span>{t("manage.start")}</span>
          <span className="!w-2" />
          <span>{t("manage.end")}</span>
        </span>
      </div>
      <ol className="w-fit space-y-1">
        {periods.map((p, index) => {
          const bad = badPeriod(periods, index);
          const field = (name: "start" | "end") => (
            <TimeField24 value={p[name]} required aria-invalid={bad} aria-describedby={bad ? "week-status" : undefined}
              aria-label={`${t("manage.periodTimes", { number: index + 1, day: names })} · ${t(`manage.${name}`)}`}
              onChange={(value) => setTime(index, name, value)} className={TIME} />
          );
          return (
            <li key={index} className="flex items-center gap-1">
              <span aria-hidden="true" className="w-8 text-sm font-semibold text-neutral-500">{index + 1}</span>
              <span dir="ltr" className="flex items-center gap-0.5 text-neutral-900">
                {field("start")}
                <span aria-hidden="true" className="text-neutral-400">–</span>
                {field("end")}
              </span>
              {/* Only the last period can go: removing a middle one would renumber the rest under their weekly use and bookings. */}
              {index === periods.length - 1 && periods.length > 1 && (
                <button type="button" aria-label={t("manage.removePeriod", { number: index + 1, day: names })}
                  onClick={() => onPeriods(periods.slice(0, -1))}
                  className="grid size-9 place-items-center rounded-lg text-neutral-500 hover:bg-red-50 hover:text-red-700">
                  <X aria-hidden="true" className="size-4" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {periods.length < MAX_PERIODS_PER_DAY && (
        <button type="button" onClick={() => onPeriods([...periods, nextPeriod(periods)])}
          className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
          <Plus aria-hidden="true" className="size-4" />
          {t("manage.addPeriod")}
        </button>
      )}
    </div>
  );
}

function DayChips({ days, label, onToggle }: { days: number[]; label: string; onToggle: (day: number) => void }) {
  const t = useTranslations("rooms");
  const tDays = useTranslations("weekdays");
  const dayName = useDayName(useLocale());
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1 sm:gap-1.5">
      {DAYS.map((day) => (
        <button key={day} type="button" aria-pressed={days.includes(day)} aria-label={dayName(day)} onClick={() => onToggle(day)}
          className="grid size-10 place-items-center rounded-full border border-neutral-300 bg-white text-sm font-medium text-neutral-700 transition-colors hover:border-blue-500 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white">
          {tDays(`short_${day}` as "short_0")}
        </button>
      ))}
      {days.length === 0 && <span className="ms-1 text-sm text-amber-800">{t("manage.chooseDays")}</span>}
    </div>
  );
}
