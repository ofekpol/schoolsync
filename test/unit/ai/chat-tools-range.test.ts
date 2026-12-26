import { beforeEach, describe, expect, it, vi } from "vitest";

const getAgendaForSchool = vi.hoisted(() => vi.fn());
vi.mock("@/lib/views/agenda", () => ({ getAgendaForSchool }));
vi.mock("@/lib/db/client", () => ({ withSchool: vi.fn() }));
vi.mock("@/lib/db/schools", () => ({ getActiveAcademicYearId: vi.fn(), getSchoolById: vi.fn() }));
vi.mock("@/lib/events/queries", () => ({ listEventTypes: vi.fn() }));

import { searchSchoolEvents } from "@/lib/ai/chat/tools";

beforeEach(() => {
  getAgendaForSchool.mockReset().mockResolvedValue([]);
});

describe("searchSchoolEvents range limit", () => {
  it("accepts one day and exactly 400 days", async () => {
    expect(await searchSchoolEvents("school", { fromDate: "2026-09-01", toDate: "2026-09-01" })).toEqual({ events: [], total: 0 });
    expect(await searchSchoolEvents("school", { fromDate: "2026-09-01", toDate: "2027-10-06" })).toEqual({ events: [], total: 0 });
  });

  it("rejects 401 days and a reversed range without reading events", async () => {
    const rejected = { events: [], error: "range_too_long" };
    expect(await searchSchoolEvents("school", { fromDate: "2026-09-01", toDate: "2027-10-07" })).toEqual(rejected);
    expect(await searchSchoolEvents("school", { fromDate: "2026-09-02", toDate: "2026-09-01" })).toEqual(rejected);
    expect(getAgendaForSchool).not.toHaveBeenCalled();
  });
});
