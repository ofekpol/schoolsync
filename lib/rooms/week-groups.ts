import type { Week, WeekPeriod } from "./week-schema";

/** School days that share the same period times. Client-safe. */
export interface DayGroup {
  days: number[];
  periods: WeekPeriod[];
}

/** The week as shared timetables: the largest group first (the regular days), the rest by their first day. */
export function groupWeek(week: Week): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const { day, periods } of [...week.days].sort((a, b) => a.day - b.day)) {
    const key = JSON.stringify(periods.map((p) => [p.start, p.end]));
    const group = groups.get(key);
    groups.set(key, { days: [...(group?.days ?? []), day], periods });
  }
  const byFirstDay = [...groups.values()];
  const main = byFirstDay.reduce<DayGroup | null>((best, g) => (best && best.days.length >= g.days.length ? best : g), null);
  return main ? [main, ...byFirstDay.filter((g) => g !== main)] : [];
}

/** Back to the stored shape: every chosen day with its group's periods, numbered from 1. */
export function ungroupWeek(groups: DayGroup[]): Week {
  return {
    days: groups
      .flatMap(({ days, periods }) =>
        periods.length === 0 ? [] : days.map((day) => ({ day, periods: periods.map((p, index) => ({ ...p, period: index + 1 })) })),
      )
      .sort((a, b) => a.day - b.day),
  };
}

/** Puts `day` in group `index` (taking it from any other), or out of the school week when it is already there. */
export function toggleDay<Group extends DayGroup>(groups: Group[], index: number, day: number): Group[] {
  const isOff = groups[index].days.includes(day);
  return groups.map((group, i) => {
    const others = group.days.filter((d) => d !== day);
    return { ...group, days: i === index && !isOff ? [...others, day].sort((a, b) => a - b) : others };
  });
}
