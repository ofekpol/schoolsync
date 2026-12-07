import { addCalendarDays } from "@/lib/datetime";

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
