import { describe, expect, it } from "vitest";
import { jerusalemWallClockToIso } from "@/lib/datetime";
import { buildDayTimeline } from "@/lib/views/day-timeline";

const DATE = "2026-10-15";

function event(id: string, start: string, end: string, options: { allDay?: boolean; from?: string; to?: string } = {}) {
  return {
    id,
    startAt: new Date(jerusalemWallClockToIso(options.from ?? DATE, start)),
    endAt: new Date(jerusalemWallClockToIso(options.to ?? DATE, end)),
    allDay: options.allDay ?? false,
  };
}

const place = (events: ReturnType<typeof event>[]) =>
  buildDayTimeline(DATE, events).blocks.map(({ event: { id }, top, bottom, column, columns }) => ({
    id, top, bottom, column, columns,
  }));

describe("buildDayTimeline", () => {
  it("orders events by Jerusalem start time and fits the axis around them", () => {
    const timeline = buildDayTimeline(DATE, [event("late", "13:00", "14:15"), event("early", "08:30", "09:30")]);

    expect(timeline.blocks.map((block) => block.event.id)).toEqual(["early", "late"]);
    expect(timeline.blocks[0]).toMatchObject({ top: 510, bottom: 570, column: 0, columns: 1 });
    expect([timeline.startHour, timeline.endHour]).toEqual([8, 15]);
  });

  it("places overlapping events side by side and reuses a freed column", () => {
    expect(place([event("a", "08:00", "09:30"), event("b", "09:00", "10:30"), event("c", "10:00", "11:00")])).toEqual([
      { id: "a", top: 480, bottom: 570, column: 0, columns: 2 },
      { id: "b", top: 540, bottom: 630, column: 1, columns: 2 },
      { id: "c", top: 600, bottom: 660, column: 0, columns: 2 },
    ]);
  });

  it("gives back-to-back events the full width", () => {
    expect(place([event("a", "08:00", "09:00"), event("b", "09:00", "10:00")]).map((block) => block.columns)).toEqual([1, 1]);
  });

  it("clips multi-day events to the day and lists full-day coverage apart", () => {
    const timeline = buildDayTimeline(DATE, [
      event("ends-today", "20:00", "10:00", { from: "2026-10-14" }),
      event("covers", "08:00", "16:00", { from: "2026-10-14", to: "2026-10-16" }),
      event("all-day", "00:00", "23:59:59", { allDay: true }),
      event("to-midnight", "22:00", "00:00", { to: "2026-10-16" }),
    ]);

    expect(timeline.allDay.map(({ id }) => id)).toEqual(["covers", "all-day"]);
    expect(timeline.blocks.map(({ event: { id }, top, bottom }) => [id, top, bottom])).toEqual([
      ["ends-today", 0, 600],
      ["to-midnight", 1320, 1440],
    ]);
  });

  it("draws very short events tall enough to read without leaving the day", () => {
    expect(place([event("a", "08:00", "08:05"), event("b", "23:50", "23:55")])).toMatchObject([
      { top: 480, bottom: 510 },
      { top: 1410, bottom: 1440 },
    ]);
  });

  it("ignores events on other days", () => {
    const timeline = buildDayTimeline(DATE, [event("yesterday", "20:00", "00:00", { from: "2026-10-14" })]);
    expect(timeline).toEqual({ allDay: [], blocks: [], startHour: 0, endHour: 0 });
  });
});
