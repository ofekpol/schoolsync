import { addCalendarDays, jerusalemWallClockMs, jerusalemWallClockToIso } from "@/lib/datetime";

/** A weekly repeat: weekdays (Sunday = 0), every N weeks, through `until` (YYYY-MM-DD, inclusive). */
export interface WeeklyRule {
  days: number[];
  intervalWeeks: number;
  until: string;
}

export const MAX_INTERVAL_WEEKS = 4;

/** Weekday of a YYYY-MM-DD date, Sunday = 0. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * Every date from `startDate` through `rule.until` that falls on one of the rule's weekdays,
 * in weeks counted from the (Sunday-based) week of `startDate`.
 */
export function expandWeekly(startDate: string, rule: WeeklyRule): string[] {
  const dates: string[] = [];
  // Days since the Sunday that starts the first week.
  let offset = weekdayOf(startDate);
  for (let date = startDate; date <= rule.until; date = addCalendarDays(date, 1), offset += 1) {
    const week = Math.floor(offset / 7);
    if (week % rule.intervalWeeks === 0 && rule.days.includes(offset % 7)) dates.push(date);
  }
  return dates;
}

/** Jerusalem calendar date and "HH:MM:SS" of an instant. */
function wallClock(instant: Date): { date: string; time: string } {
  const iso = new Date(jerusalemWallClockMs(instant)).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Start/end of an occurrence on `date`: the template's Jerusalem wall-clock times, and its length in days. */
export function occurrenceTimes(startAt: Date, endAt: Date, date: string): { startAt: string; endAt: string } {
  const start = wallClock(startAt);
  const end = wallClock(endAt);
  return {
    startAt: jerusalemWallClockToIso(date, start.time),
    endAt: jerusalemWallClockToIso(addCalendarDays(date, daysBetween(start.date, end.date)), end.time),
  };
}

/** The rule with `startDate`'s weekday always among its days (the first occurrence is the start date). */
export function withStartDay(rule: WeeklyRule, startDate: string): WeeklyRule {
  const days = [...new Set([...rule.days, weekdayOf(startDate)])].sort((a, b) => a - b);
  return { ...rule, days };
}
