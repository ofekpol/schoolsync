import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { roomBookingSeries, roomBookings } from "@/lib/db/schema-rooms";
import type { StaffUserRecord } from "@/lib/db/staff";
import { releaseSlot, setSlot } from "@/lib/rooms/slots";
import { RoomsFixture, jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStaffUser: (...args: unknown[]) => getStaffUserMock(...args),
}));

import { POST } from "@/app/api/v1/rooms/bookings/route";
import { DELETE } from "@/app/api/v1/rooms/bookings/[groupId]/route";
import { GET as GET_SERIES, PUT } from "@/app/api/v1/rooms/series/[seriesId]/route";

const fx = new RoomsFixture(testSchoolA);
// Tuesday 2026-12-01, 09:00 Jerusalem: period 1 (08:00–08:45) is over, period 2 is not.
const NOW = new Date("2026-12-01T07:00:00Z");
const TUESDAYS = { days: [2], intervalWeeks: 1, until: "2026-12-22" };

type SeriesBody = { seriesId: string; booked: string[]; skipped: { date: string; reason: string }[] };

describe.skipIf(skipIfNoTestDb)("room booking series", () => {
  let roomId: string;
  let teacher: StaffUserRecord;

  beforeEach(async () => {
    if (shouldSkip()) return;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    await fx.cleanup();
    await fx.enableRooms();
    await fx.setWeek();
    await fx.activeYear("2026-09-01", "2027-06-30");
    roomId = await fx.room("מעבדה");
    teacher = await fx.staff("viewer", ["rooms.book"]);
    getStaffUserMock.mockReset();
    getStaffUserMock.mockResolvedValue(teacher);
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (!shouldSkip()) await fx.cleanup();
  });

  function book(body: Record<string, unknown>) {
    return POST(jsonRequest("/api/v1/rooms/bookings", "POST", body));
  }
  async function bookSeries(periods: number[], recurrence: Record<string, unknown> = TUESDAYS, date = "2026-12-01") {
    const res = await book({ roomId, date, periods, recurrence });
    return { status: res.status, body: (await res.json()) as SeriesBody & { error?: string } };
  }
  const activeDates = async (period: number) =>
    (
      await testDb!
        .select({ date: roomBookings.date })
        .from(roomBookings)
        .where(and(eq(roomBookings.roomId, roomId), eq(roomBookings.period, period), isNull(roomBookings.canceledAt)))
    ).map((row) => row.date).sort();

  it("books every free Tuesday and reports the one someone else took", async () => {
    getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.book"]));
    expect((await book({ roomId, date: "2026-12-15", periods: [2] })).status).toBe(201);
    getStaffUserMock.mockResolvedValue(teacher);
    const { status, body } = await bookSeries([2]);
    expect(status).toBe(201);
    expect(body.booked).toEqual(["2026-12-01", "2026-12-08", "2026-12-22"]);
    expect(body.skipped).toEqual([{ date: "2026-12-15", reason: "booked" }]);
  });

  it("skips weekly-slot dates except the released one", async () => {
    const manager = await fx.staff("admin");
    const slot = (await setSlot(testSchoolA, roomId, { day: 2, period: 2, label: "ז1" }, manager.id))!;
    await releaseSlot(testSchoolA, slot.id, "2026-12-08", manager.id);
    const { body } = await bookSeries([2]);
    expect(body.booked).toEqual(["2026-12-08"]);
    expect(body.skipped.map((s) => s.reason)).toEqual(["slot_taken", "slot_taken", "slot_taken"]);
  });

  it("skips a repeat day the school week does not have", async () => {
    const { body } = await bookSeries([2], { days: [2, 3], intervalWeeks: 1, until: "2026-12-09" });
    expect(body.booked).toEqual(["2026-12-01", "2026-12-08"]);
    expect(body.skipped).toEqual([
      { date: "2026-12-02", reason: "not_in_week" },
      { date: "2026-12-09", reason: "not_in_week" },
    ]);
  });

  it("skips today when the period is already over", async () => {
    const { body } = await bookSeries([1], { ...TUESDAYS, until: "2026-12-08" });
    expect(body.booked).toEqual(["2026-12-08"]);
    expect(body.skipped).toEqual([{ date: "2026-12-01", reason: "period_over" }]);
  });

  it("refuses with nothing_free, and writes no series, when every date is taken", async () => {
    const manager = await fx.staff("admin");
    await setSlot(testSchoolA, roomId, { day: 2, period: 2, label: "ז1" }, manager.id);
    const { status, body } = await bookSeries([2], { ...TUESDAYS, until: "2026-12-08" });
    expect({ status, error: body.error }).toEqual({ status: 409, error: "nothing_free" });
    expect(await testDb!.select().from(roomBookingSeries).where(eq(roomBookingSeries.roomId, roomId))).toHaveLength(0);
  });

  it("refuses a start date whose weekday is not in the rule", async () => {
    const { status, body } = await bookSeries([2], { ...TUESDAYS, days: [0] });
    expect({ status, error: body.error }).toEqual({ status: 400, error: "start_not_in_days" });
  });

  it("cancels one date without touching the rest of the series", async () => {
    await bookSeries([2]);
    const [row] = await testDb!.select().from(roomBookings).where(and(eq(roomBookings.roomId, roomId), eq(roomBookings.date, "2026-12-08")));
    const ctx = { params: Promise.resolve({ groupId: row.groupId }) };
    expect((await DELETE(jsonRequest(`/api/v1/rooms/bookings/${row.groupId}`, "DELETE"), ctx)).status).toBe(204);
    expect(await activeDates(2)).toEqual(["2026-12-01", "2026-12-15", "2026-12-22"]);
  });

  it("cancels the whole series only for its owner or a room manager", async () => {
    await bookSeries([2]);
    const [row] = await testDb!.select().from(roomBookings).where(eq(roomBookings.roomId, roomId)).limit(1);
    const ctx = { params: Promise.resolve({ groupId: row.groupId }) };
    const url = `/api/v1/rooms/bookings/${row.groupId}?scope=series`;
    getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.book"]));
    const refused = await DELETE(jsonRequest(url, "DELETE"), ctx);
    expect({ status: refused.status, body: await refused.json() }).toEqual({ status: 403, body: { error: "not_yours" } });
    getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.manage"]));
    expect((await DELETE(jsonRequest(url, "DELETE"), ctx)).status).toBe(204);
    expect(await activeDates(2)).toEqual([]);
  });

  it("keeps today's bookings whose period is over when the series is canceled", async () => {
    vi.setSystemTime(new Date("2026-12-01T05:00:00Z")); // 07:00, before period 1
    await bookSeries([1, 2], { ...TUESDAYS, until: "2026-12-08" });
    vi.setSystemTime(NOW);
    const [row] = await testDb!.select().from(roomBookings).where(eq(roomBookings.roomId, roomId)).limit(1);
    const ctx = { params: Promise.resolve({ groupId: row.groupId }) };
    expect((await DELETE(jsonRequest(`/api/v1/rooms/bookings/${row.groupId}?scope=series`, "DELETE"), ctx)).status).toBe(204);
    expect(await activeDates(1)).toEqual(["2026-12-01"]);
    expect(await activeDates(2)).toEqual([]);
  });

  it("keeps the dates before the edited date when the series is edited from a later day", async () => {
    const { body } = await bookSeries([2]);
    const ctx = { params: Promise.resolve({ seriesId: body.seriesId }) };
    const update = { date: "2026-12-15", periods: [3], recurrence: TUESDAYS };
    expect((await PUT(jsonRequest(`/api/v1/rooms/series/${body.seriesId}`, "PUT", update), ctx)).status).toBe(200);
    expect(await activeDates(2)).toEqual(["2026-12-01", "2026-12-08"]);
    expect(await activeDates(3)).toEqual(["2026-12-15", "2026-12-22"]);
  });

  it("rebooks the series on another period when it is edited", async () => {
    const { body } = await bookSeries([2]);
    const ctx = { params: Promise.resolve({ seriesId: body.seriesId }) };
    const update = { date: "2026-12-01", periods: [3], note: "חדש", recurrence: TUESDAYS };
    const res = await PUT(jsonRequest(`/api/v1/rooms/series/${body.seriesId}`, "PUT", update), ctx);
    expect(res.status).toBe(200);
    expect(await activeDates(2)).toEqual([]);
    expect(await activeDates(3)).toEqual(["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22"]);
    const rule = await (await GET_SERIES(jsonRequest(`/api/v1/rooms/series/${body.seriesId}`, "GET"), ctx)).json();
    expect(rule).toMatchObject({ periods: [3], note: "חדש", days: [2], until: "2026-12-22" });
  });
});
