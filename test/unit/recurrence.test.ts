import { describe, expect, it } from "vitest";
import { expandWeekly } from "@/lib/recurrence";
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
