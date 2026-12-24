import { describe, expect, it } from "vitest";
import { groupWeek, toggleDay, ungroupWeek } from "@/lib/rooms/week-groups";
import { DEFAULT_WEEK, type Week } from "@/lib/rooms/week-schema";

const p = (period: number, start: string, end: string) => ({ period, start, end });
const LONG = [p(1, "08:00", "08:45"), p(2, "08:50", "09:35")];
const SHORT = [p(1, "08:30", "09:10")];

describe("week groups", () => {
  it("puts the largest group of identical days first", () => {
    const week: Week = { days: [{ day: 0, periods: SHORT }, ...[1, 2, 4].map((day) => ({ day, periods: LONG })), { day: 5, periods: SHORT }] };
    expect(groupWeek(week)).toEqual([{ days: [1, 2, 4], periods: LONG }, { days: [0, 5], periods: SHORT }]);
  });

  const allDifferent: Week = {
    days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, periods: [p(1, `0${day + 1}:00`, `0${day + 1}:45`), p(2, `1${day}:00`, `1${day}:30`)] })),
  };
  it.each<[string, Week]>([
    ["the default week", DEFAULT_WEEK],
    ["a week where every day differs", allDifferent],
    ["a single day", { days: [{ day: 3, periods: SHORT }] }],
    ["days that share the count but not the times", { days: [{ day: 0, periods: LONG }, { day: 1, periods: [LONG[0], p(2, "08:55", "09:35")] }] }],
  ])("loads and saves back unchanged: %s", (_name, week) => {
    expect(ungroupWeek(groupWeek(week))).toEqual(week);
  });

  it("moves a day between groups, and out of the week when toggled where it is", () => {
    const groups = [{ days: [0, 1], periods: LONG }, { days: [5], periods: SHORT }];
    expect(toggleDay(groups, 1, 1).map((g) => g.days)).toEqual([[0], [1, 5]]);
    expect(ungroupWeek(toggleDay(groups, 1, 5)).days.map((d) => d.day)).toEqual([0, 1]);
  });
});
