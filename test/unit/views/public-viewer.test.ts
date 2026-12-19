import { describe, expect, it } from "vitest";
import {
  shouldPollPublicViewer,
  shouldRefreshPublicEvents,
  toPublicEventPayload,
  type PublicViewerEvent,
} from "@/lib/views/public-viewer";
import { groupByWeek } from "@/lib/views/agenda-model";

const baseEvent: PublicViewerEvent = {
  id: "event-1",
  title: "מסע שכבה",
  startAt: "2026-09-15T06:00:00.000Z",
  endAt: "2026-09-15T09:00:00.000Z",
  allDay: false,
  description: null,
  location: null,
  eventTypeId: "type-1",
  eventTypeKey: "trip",
  eventTypeLabelHe: "טיול",
  eventTypeColor: "#0ea5e9",
  eventTypeGlyph: "compass",
  grades: [9, 10],
  status: "approved",
  isCanceled: false,
  isUpdated: false,
};

describe("public viewer event refresh decisions", () => {
  it("polls only while the document is visible", () => {
    expect(shouldPollPublicViewer(true)).toBe(true);
    expect(shouldPollPublicViewer(false)).toBe(false);
  });

  it("fetches full events only when the lightweight signature changes", () => {
    expect(shouldRefreshPublicEvents("2:4:now", "2:4:now")).toBe(false);
    expect(shouldRefreshPublicEvents("2:4:now", "3:5:later")).toBe(true);
  });
});

describe("public viewer payload mapping", () => {
  it("serializes Date-backed agenda items once at the boundary", () => {
    const payload = toPublicEventPayload({
      ...baseEvent,
      startAt: new Date("2026-09-15T06:00:00.000Z"),
      endAt: new Date("2026-09-15T09:00:00.000Z"),
    });

    expect(payload.startAt).toBe("2026-09-15T06:00:00.000Z");
    expect(payload.endAt).toBe("2026-09-15T09:00:00.000Z");
    expect(payload.grades).toEqual([9, 10]);
  });
});

describe("agenda grouping", () => {
  it("groups public events by Sunday-start Jerusalem weeks without server-only imports", () => {
    const weeks = groupByWeek([
      { ...baseEvent, startAt: new Date("2026-09-15T06:00:00.000Z"), endAt: new Date("2026-09-15T09:00:00.000Z") },
      { ...baseEvent, id: "event-2", startAt: new Date("2026-09-21T06:00:00.000Z"), endAt: new Date("2026-09-21T09:00:00.000Z") },
    ]);

    expect(weeks.map((week) => week.weekStart)).toEqual(["2026-09-13", "2026-09-20"]);
  });
});
