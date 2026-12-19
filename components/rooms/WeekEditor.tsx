"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { MAX_PERIODS_PER_DAY, hhmm, minutesOf, type Week, type WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { roomsFetch } from "./rooms-api";
import { useDayName } from "./day-names";
import { TimeField24 } from "./TimeField24";
import { useRoomsErrorText } from "./error-text";

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const NEW_PERIOD_MINUTES = 45;
const BREAK_MINUTES = 5;
const TIME = "w-[4.5rem] rounded-lg text-center border border-black/[0.13] px-1.5 py-1 text-sm tabular-nums aria-invalid:border-red-600 aria-invalid:bg-red-50";

type Draft = Record<number, WeekPeriod[]>;

const toDraft = (week: Week): Draft => Object.fromEntries(week.days.map((d) => [d.day, d.periods]));

function toWeek(draft: Draft): Week {
  return {
    days: DAYS.filter((day) => draft[day]?.length).map((day) => ({
      day,
      periods: draft[day].map((p, index) => ({ ...p, period: index + 1 })),
    })),
  };
}

function nextPeriod(periods: WeekPeriod[]): WeekPeriod {
  const last = periods.at(-1);
  const start = last ? minutesOf(last.end) + BREAK_MINUTES : 8 * 60;
  return { period: periods.length + 1, start: hhmm(start), end: hhmm(Math.min(start + NEW_PERIOD_MINUTES, 23 * 60 + 59)) };
}

/** A period is wrong when it ends before it starts, or starts before the previous one ends. */
export function badPeriod(periods: WeekPeriod[], index: number): boolean {
  const p = periods[index];
  if (!p.start || !p.end || p.start >= p.end) return true;
  return index > 0 && p.start < periods[index - 1].end;
}

/** The school's days and period times. `initial` is the saved week, or a suggested default. */
export function WeekEditor({ initial }: { initial: Week }) {
  const t = useTranslations("rooms");
  const dayName = useDayName(useLocale());
  const errorText = useRoomsErrorText();
  const router = useRouter();
  const [saved, setSaved] = useState<Draft>(() => toDraft(initial));
  const [draft, setDraft] = useState<Draft>(saved);
  // Periods of a day that was unticked, so ticking it again brings them back.
  const [parked, setParked] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(toWeek(draft)) !== JSON.stringify(toWeek(saved));

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setDay = (day: number, periods: WeekPeriod[]) => {
    setStatus(null);
    setDraft((d) => ({ ...d, [day]: periods }));
  };
  const setTime = (day: number, index: number, field: "start" | "end", value: string) =>
    setDay(day, draft[day].map((p, i) => (i === index ? { ...p, [field]: value } : p)));

  function toggleDay(day: number, on: boolean) {
    if (on) return setDay(day, parked[day]?.length ? parked[day] : saved[day]?.length ? saved[day] : [nextPeriod([])]);
    setParked((p) => ({ ...p, [day]: draft[day] ?? [] }));
    setDay(day, []);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const badDay = DAYS.find((day) => (draft[day] ?? []).some((_, i) => badPeriod(draft[day], i)));
    if (badDay !== undefined) {
      const index = draft[badDay].findIndex((_, i) => badPeriod(draft[badDay], i));
      return setStatus({ error: true, text: t("manage.weekInvalidAt", { day: dayName(badDay), number: index + 1 }) });
    }
    setBusy(true);
    const result = await roomsFetch("/api/v1/rooms/week", "PUT", { week: toWeek(draft) });
    setBusy(false);
    if (!result.ok) return setStatus({ error: true, text: errorText(result.error, result.details) });
    setSaved(draft);
    setParked({});
    setStatus({ error: false, text: t("manage.saved") });
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {DAYS.map((day) => {
          const periods = draft[day] ?? [];
          const name = dayName(day);
          return (
            <fieldset key={day} className={cn("rounded-xl border p-3", periods.length ? "border-neutral-200 bg-white" : "border-dashed border-neutral-300 bg-neutral-50")}>
              <legend className="sr-only">{name}</legend>
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" checked={periods.length > 0} onChange={(e) => toggleDay(day, e.target.checked)} className="size-4 accent-blue-600" />
                {t("manage.schoolDay", { day: name })}
              </label>
              <ol className="mt-2 space-y-1.5">
                {periods.map((p, index) => {
                  const bad = badPeriod(periods, index);
                  const what = t("manage.periodTimes", { number: index + 1, day: name });
                  return (
                    <li key={index} className="flex items-center gap-1.5 text-sm">
                      <span className="w-12 shrink-0 text-neutral-600">{t("period", { number: index + 1 })}</span>
                      <TimeField24 value={p.start} required aria-invalid={bad} aria-describedby={bad ? "week-status" : undefined} aria-label={`${what} · ${t("manage.start")}`} onChange={(v) => setTime(day, index, "start", v)} className={TIME} />
                      <span aria-hidden="true">–</span>
                      <TimeField24 value={p.end} required aria-invalid={bad} aria-describedby={bad ? "week-status" : undefined} aria-label={`${what} · ${t("manage.end")}`} onChange={(v) => setTime(day, index, "end", v)} className={TIME} />
                      {/* Only the last period can go: removing a middle one would renumber the rest under their weekly use and bookings. */}
                      {index === periods.length - 1 ? (
                        <button type="button" aria-label={t("manage.removePeriod", { number: index + 1, day: name })} onClick={() => setDay(day, periods.slice(0, -1))} className="rounded p-1 text-neutral-500 hover:bg-red-50 hover:text-red-700">
                          <X aria-hidden="true" className="size-4" />
                        </button>
                      ) : (
                        <span aria-hidden="true" className="w-6" />
                      )}
                    </li>
                  );
                })}
              </ol>
              {periods.length > 0 && periods.length < MAX_PERIODS_PER_DAY && (
                <button type="button" onClick={() => setDay(day, [...periods, nextPeriod(periods)])} className="mt-2 flex items-center gap-1 text-sm text-blue-700 hover:underline">
                  <Plus aria-hidden="true" className="size-4" />
                  {t("manage.addPeriod")}
                </button>
              )}
            </fieldset>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !dirty} className="sg-button-primary rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {t("manage.saveWeek")}
        </button>
        {dirty && (
          <>
            <button type="button" onClick={() => { setDraft(saved); setParked({}); setStatus(null); }} className="rounded-lg px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100">
              {t("manage.undoChanges")}
            </button>
            <span className="text-sm text-amber-800">{t("manage.unsaved")}</span>
          </>
        )}
        <button type="button" onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
          className="rounded-lg px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100">
          {t("manage.close")}
        </button>
        <p id="week-status" role={status?.error ? "alert" : "status"} className={status?.error ? "basis-full text-sm text-red-700" : "text-sm text-emerald-800"}>
          {status?.text}
        </p>
      </div>
    </form>
  );
}
