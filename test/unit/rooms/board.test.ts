import { describe, expect, it } from "vitest";
import type { Cell } from "@/lib/rooms/day";
import { cellSpans, currentPeriod } from "@/lib/rooms/spans";
import { parseRoomsQuery, roomsQueryHref } from "@/components/rooms/board/rooms-query";
import { adjacentSchoolDays, schoolDaysOfWeek } from "@/components/rooms/board/DayPicker";
import { DEFAULT_WEEK } from "@/lib/rooms/week-schema";

const free = (period: number, over = false): Cell => ({ period, state: "free", released: false, over });
const booked = (period: number, groupId: string, over = false): Cell =>
  ({ period, state: "booked", groupId, staffName: "דנה", note: null, mine: false, over });
const weekly = (period: number, label: string): Cell =>
  ({ period, state: "weekly", slotId: `s${period}`, label, staffName: null, over: false });

describe("cellSpans", () => {
  it("merges one booking group and one weekly label across consecutive periods; free cells stay single", () => {
    const spans = cellSpans([free(1), booked(2, "g"), booked(3, "g"), weekly(4, "ז1"), weekly(5, "ז1"), weekly(6, "ח2"), free(7), free(8)]);
    expect(spans.map((s) => [s.first, s.last])).toEqual([[1, 1], [2, 3], [4, 5], [6, 6], [7, 7], [8, 8]]);
  });

  it("does not merge different groups, gaps left by a period filter, or ended with current periods", () => {
    expect(cellSpans([booked(2, "a"), booked(3, "b")])).toHaveLength(2);
    expect(cellSpans([booked(2, "g"), booked(4, "g")])).toHaveLength(2);
    expect(cellSpans([booked(2, "g", true), booked(3, "g", false)])).toHaveLength(2);
  });
});

describe("currentPeriod", () => {
  const periods = [
    { period: 1, start: "08:00", end: "08:45" },
    { period: 2, start: "08:50", end: "09:35" },
  ];
  it("is the running period, or the next one during a break, and none before or after the day", () => {
    expect(currentPeriod(periods, "07:30")).toBeNull();
    expect(currentPeriod(periods, "08:10")).toBe(1);
    expect(currentPeriod(periods, "08:47")).toBe(2);
    expect(currentPeriod(periods, "09:40")).toBeNull();
  });
});

describe("rooms query", () => {
  it("round-trips filters and leaves the default date out of the URL", () => {
    const filters = { date: "2026-12-02", periods: [4, 3], view: "free" as const, q: "מעבדה" };
    const href = roomsQueryHref(filters, "2026-12-01");
    expect(href).toBe("/rooms?date=2026-12-02&periods=3%2C4&free=1&q=%D7%9E%D7%A2%D7%91%D7%93%D7%94");
    const back = parseRoomsQuery(new URLSearchParams(href.split("?")[1]), "2026-12-01");
    expect(back).toEqual({ ...filters, periods: [3, 4] });
    expect(roomsQueryHref({ date: "2026-12-01", periods: [], view: "all", q: "" }, "2026-12-01")).toBe("/rooms");
  });

  it("falls back to the default date and no filter on a malformed query", () => {
    expect(parseRoomsQuery({ date: "2026-02-30", mine: "1" }, "2026-12-01")).toEqual({
      date: "2026-12-01", periods: [], view: "all", q: "",
    });
    expect(parseRoomsQuery({ mine: "1" }, "2026-12-01").view).toBe("mine");
  });
});

describe("week strip", () => {
  it("lists the school days of the date's week and the school days around it", () => {
    expect(schoolDaysOfWeek("2026-12-01", DEFAULT_WEEK)).toEqual([
      "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
    ]);
    // Friday → Sunday skips Saturday.
    expect(adjacentSchoolDays("2026-12-04", DEFAULT_WEEK)).toEqual(["2026-12-03", "2026-12-06"]);
  });
});
