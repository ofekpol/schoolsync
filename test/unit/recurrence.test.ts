import { describe, expect, it } from "vitest";
import { expandWeekly, occurrenceTimes } from "@/lib/recurrence";
import { RecurrenceSchema } from "@/lib/validations/recurrence";

describe("expandWeekly", () => {
  it("lists every Sunday and Wednesday through the end date", () => {
    expect(expandWeekly("2026-12-06", { days: [0, 3], intervalWeeks: 1, until: "2026-12-20" })).toEqual([
      "2026-12-06", "2026-12-09", "2026-12-13", "2026-12-16", "2026-12-20",
    ]);
  });

  it("skips weeks for every second Tuesday, anchored on the start's week", () => {
    expect(expandWeekly("2026-12-08", { days: [2], intervalWeeks: 2, until: "2027-01-05" })).toEqual([
      "2026-12-08", "2026-12-22", "2027-01-05",
    ]);
  });

  it("drops days of the first week that fall before the start", () => {
    expect(expandWeekly("2026-12-09", { days: [0, 3], intervalWeeks: 1, until: "2026-12-13" })).toEqual([
      "2026-12-09", "2026-12-13",
    ]);
  });

  it("returns nothing when the end is before the start", () => {
    expect(expandWeekly("2026-12-09", { days: [3], intervalWeeks: 1, until: "2026-12-08" })).toEqual([]);
  });
});

describe("RecurrenceSchema", () => {
  it("rejects no days, an out-of-range day and an interval over 4 weeks", () => {
    expect(RecurrenceSchema.safeParse({ days: [], intervalWeeks: 1, until: "2026-12-20" }).success).toBe(false);
    expect(RecurrenceSchema.safeParse({ days: [7], intervalWeeks: 1, until: "2026-12-20" }).success).toBe(false);
    expect(RecurrenceSchema.safeParse({ days: [1], intervalWeeks: 5, until: "2026-12-20" }).success).toBe(false);
  });

  it("dedupes and sorts the days", () => {
    expect(RecurrenceSchema.parse({ days: [3, 0, 3], intervalWeeks: 2, until: "2026-12-20" }).days).toEqual([0, 3]);
  });
});

describe("occurrenceTimes", () => {
  it("keeps the Jerusalem wall-clock times on another date", () => {
    const times = occurrenceTimes(new Date("2026-12-06T10:00:00+02:00"), new Date("2026-12-06T11:30:00+02:00"), "2026-12-16");
    expect(times).toEqual({ startAt: "2026-12-16T10:00:00+02:00", endAt: "2026-12-16T11:30:00+02:00" });
  });

  it("keeps 10:00 local across the spring DST switch", () => {
    const times = occurrenceTimes(new Date("2027-03-21T10:00:00+02:00"), new Date("2027-03-21T11:00:00+02:00"), "2027-03-28");
    expect(times).toEqual({ startAt: "2027-03-28T10:00:00+03:00", endAt: "2027-03-28T11:00:00+03:00" });
  });

  it("keeps an all-day event's end at 23:59:59 of its own day", () => {
    const times = occurrenceTimes(new Date("2026-12-06T00:00:00+02:00"), new Date("2026-12-06T23:59:59+02:00"), "2026-12-09");
    expect(times).toEqual({ startAt: "2026-12-09T00:00:00+02:00", endAt: "2026-12-09T23:59:59+02:00" });
  });
});
