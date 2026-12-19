import { describe, expect, it } from "vitest";
import { getCalendarDateStatusDetail } from "@/lib/views/date-status";

function event(
  eventTypeKey: string,
  startAt: string,
  endAt: string,
  isCanceled = false,
) {
  return {
    eventTypeKey,
    eventTypeColor: "#64748b",
    startAt: new Date(`${startAt}T00:00:00Z`),
    endAt: new Date(`${endAt}T00:00:00Z`),
    isCanceled,
  };
}

describe("getCalendarDateStatus", () => {
  it("marks Friday and Saturday as faint weekends", () => {
    expect(getCalendarDateStatusDetail(new Date("2026-09-04T12:00:00Z"), []).status).toBe("weekend");
    expect(getCalendarDateStatusDetail(new Date("2026-09-05T12:00:00Z"), []).status).toBe("weekend");
  });

  it("gives an approved holiday precedence over vacation and weekend", () => {
    const events = [
      event("holiday", "2026-09-04", "2026-09-06"),
      event("vacation", "2026-09-04", "2026-09-06"),
    ];
    expect(getCalendarDateStatusDetail(new Date("2026-09-04T12:00:00Z"), events).status).toBe("holiday");
  });

  it("marks custom holiday and vacation event types as closures", () => {
    expect(
      getCalendarDateStatusDetail(
        new Date("2026-09-06T12:00:00Z"),
        [event("bridge-vacation", "2026-09-06", "2026-09-07")],
      ).status,
    ).toBe("vacation");
    expect(
      getCalendarDateStatusDetail(
        new Date("2026-09-07T12:00:00Z"),
        [event("national_holiday", "2026-09-07", "2026-09-08")],
      ).status,
    ).toBe("holiday");
  });

  it("ignores cancelled closure events", () => {
    expect(
      getCalendarDateStatusDetail(
        new Date("2026-09-06T12:00:00Z"),
        [event("holiday", "2026-09-06", "2026-09-07", true)],
      ).status,
    ).toBe("normal");
  });
});
