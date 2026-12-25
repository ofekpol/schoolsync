import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  calendarDaysBetween,
  jerusalemDateString,
  jerusalemOffset,
  jerusalemTimeString,
  jerusalemWallClockMs,
  jerusalemWallClockToIso,
  utcDateString,
} from "@/lib/datetime";

describe("jerusalemWallClockToIso", () => {
  it("uses +02:00 in winter (after the 25 Oct 2026 switch)", () => {
    expect(jerusalemWallClockToIso("2026-10-27", "00:00:00")).toBe("2026-10-27T00:00:00+02:00");
  });

  it("uses +03:00 in summer", () => {
    expect(jerusalemWallClockToIso("2026-09-10", "08:30")).toBe("2026-09-10T08:30:00+03:00");
  });

  it("resolves each side of the DST switch day correctly", () => {
    expect(jerusalemWallClockToIso("2026-10-24", "23:59:59")).toBe("2026-10-24T23:59:59+03:00");
    expect(jerusalemWallClockToIso("2026-10-25", "12:00")).toBe("2026-10-25T12:00:00+02:00");
    expect(jerusalemWallClockToIso("2027-03-27", "00:00:00")).toBe("2027-03-27T00:00:00+03:00");
  });

  it("always lands on local midnight for all-day starts", () => {
    for (const date of ["2026-09-01", "2026-10-27", "2027-01-15", "2027-04-20"]) {
      const iso = jerusalemWallClockToIso(date, "00:00:00");
      expect(jerusalemOffset(new Date(iso))).toBe(iso.slice(-6));
    }
  });
});

describe("addCalendarDays", () => {
  it("crosses month and year boundaries", () => {
    expect(addCalendarDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("calendarDaysBetween", () => {
  it("counts across DST switches and year ends, and is negative backwards", () => {
    expect(calendarDaysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(calendarDaysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(calendarDaysBetween("2026-09-02", "2026-09-01")).toBe(-1);
  });
});

describe("utcDateString", () => {
  it("reads the UTC day, zero-padded", () => {
    expect(utcDateString(new Date("2026-09-01T23:30:00Z"))).toBe("2026-09-01");
  });
});

describe("jerusalemWallClockMs", () => {
  it("maps local midnight in summer (IDT) to UTC midnight of the same date", () => {
    const ms = jerusalemWallClockMs(new Date("2026-10-22T00:00:00+03:00"));
    expect(new Date(ms).toISOString()).toBe("2026-10-22T00:00:00.000Z");
  });

  it("maps local midnight in winter (IST) to UTC midnight of the same date", () => {
    const ms = jerusalemWallClockMs(new Date("2026-12-03T00:00:00+02:00"));
    expect(new Date(ms).toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });

  it("keeps the local hour for timed instants", () => {
    const ms = jerusalemWallClockMs(new Date("2026-11-17T08:00:00Z")); // 10:00 IST
    expect(new Date(ms).toISOString()).toBe("2026-11-17T10:00:00.000Z");
  });
});

describe("jerusalemDateString", () => {
  it("uses the Jerusalem calendar day, not UTC", () => {
    expect(jerusalemDateString(new Date("2026-10-26T22:30:00Z"))).toBe("2026-10-27");
    expect(jerusalemDateString(new Date("2026-10-26T20:30:00Z"))).toBe("2026-10-26");
    expect(jerusalemDateString(new Date("2026-09-14T21:30:00Z"))).toBe("2026-09-15");
  });
});

describe("jerusalemTimeString", () => {
  it("formats the Jerusalem wall clock as HH:MM", () => {
    expect(jerusalemTimeString(new Date("2026-11-12T08:30:00Z"))).toBe("10:30");
    expect(jerusalemTimeString(new Date("2026-07-01T21:05:00Z"))).toBe("00:05");
  });
});
