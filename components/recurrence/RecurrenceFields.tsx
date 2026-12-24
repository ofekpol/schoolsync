"use client";

import { useTranslations, useLocale } from "next-intl";
import { Repeat } from "lucide-react";
import { useDayName } from "@/components/rooms/day-names";
import { expandWeekly, MAX_INTERVAL_WEEKS, weekdayOf, withStartDay, type WeeklyRule } from "@/lib/recurrence";

interface RecurrenceFieldsProps {
  /** First occurrence (YYYY-MM-DD); its weekday is always part of the rule. */
  startDate: string;
  /** Latest allowed end date: the end of the active academic year. */
  maxUntil: string;
  /** The rule; its days need not hold the start's weekday, which is always added (and moves with the start). */
  value: WeeklyRule | null;
  onChange: (rule: WeeklyRule | null) => void;
  /** Dates of the rule that will be left out, so the count matches what is saved. */
  except?: string[];
}

/** Sunday to Friday: the school week. */
const SCHOOL_DAYS = [0, 1, 2, 3, 4, 5];
const INTERVALS = Array.from({ length: MAX_INTERVAL_WEEKS }, (_, index) => index + 1);
const control =
  "min-h-11 rounded-[12px] border-2 border-[var(--sg-hairline)] bg-[var(--sg-surface-2)] px-3 text-sm outline-none focus:border-sky-400 focus:bg-white";

/** "Repeats weekly" switch with weekdays, every N weeks and an end date. */
export function RecurrenceFields({ startDate, maxUntil, value, onChange, except = [] }: RecurrenceFieldsProps) {
  const t = useTranslations("recurrence");
  const dayName = useDayName(useLocale());
  const startDay = startDate ? weekdayOf(startDate) : null;
  const rule = value && startDate ? withStartDay(value, startDate) : value;
  const count = rule && startDate ? expandWeekly(startDate, rule).filter((date) => !except.includes(date)).length : 0;

  function toggleDay(day: number) {
    if (!value) return;
    // Store only the extra days, so a new start date does not leave the old weekday ticked.
    const extra = value.days.filter((d) => d !== startDay);
    const days = extra.includes(day) ? extra.filter((d) => d !== day) : [...extra, day].sort((a, b) => a - b);
    onChange({ ...value, days });
  }

  return (
    <fieldset className="space-y-3 rounded-[18px] border-2 border-[var(--sg-hairline)] p-4">
      <label className="flex items-center gap-2 text-base font-medium text-[var(--sg-ink)]">
        <input
          type="checkbox"
          checked={rule !== null}
          disabled={!startDate}
          aria-label={t("repeat")}
          onChange={(e) =>
            onChange(e.target.checked ? { days: [], intervalWeeks: 1, until: maxUntil } : null)
          }
        />
        <Repeat className="size-4" aria-hidden="true" />
        <span>{t("repeat")}</span>
      </label>
      {rule && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("days")}>
            {SCHOOL_DAYS.map((day) => (
              <label key={day} className="flex min-h-11 items-center gap-1.5 rounded-full border-2 border-[var(--sg-hairline)] px-3 text-sm has-[:checked]:border-sky-500 has-[:checked]:bg-sky-50">
                <input
                  type="checkbox"
                  checked={rule.days.includes(day)}
                  disabled={day === startDay}
                  aria-label={dayName(day)}
                  onChange={() => toggleDay(day)}
                />
                <span>{dayName(day)}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <span>{t("every")}</span>
              <select
                className={control}
                value={rule.intervalWeeks}
                onChange={(e) => onChange({ ...value!, intervalWeeks: Number(e.target.value) })}
              >
                {INTERVALS.map((weeks) => (
                  <option key={weeks} value={weeks}>{t("weeks", { count: weeks })}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span>{t("until")}</span>
              <input
                type="date"
                className={control}
                value={rule.until}
                min={startDate}
                max={maxUntil}
                onChange={(e) => onChange({ ...value!, until: e.target.value })}
              />
            </label>
          </div>
          <p className="text-sm text-[var(--sg-ink-soft)]" aria-live="polite">{t("summary", { count })}</p>
        </>
      )}
    </fieldset>
  );
}
