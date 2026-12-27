import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { roomBookingSeries, roomBookings } from "@/lib/db/schema-rooms";
import type { StaffUserRecord } from "@/lib/db/staff";
import { cancelBooking } from "@/lib/rooms/bookings";
import { cancelSeries, getSeries, updateSeries } from "@/lib/rooms/series";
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
import { POST as PREVIEW } from "@/app/api/v1/rooms/series/preview/route";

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

  it("opens an earlier date with the period it is booked on, after a later edit moved the rest", async () => {
    const { body } = await bookSeries([2]);
    await updateSeries({ ...teacher, schoolId: testSchoolA }, body.seriesId, { date: "2026-12-15", periods: [3], recurrence: TUESDAYS }, false);
    const rule = async (date: string) => (await getSeries({ ...teacher, schoolId: testSchoolA }, body.seriesId, date))!.periods;
    expect(await rule("2026-12-08")).toEqual([2]);
    expect(await rule("2026-12-15")).toEqual([3]);
    const later = (await getSeries({ ...teacher, schoolId: testSchoolA }, body.seriesId, "2026-12-08"))!.later;
    expect(later).toEqual({ date: "2026-12-15", periods: [3], note: null });
  });

  it("previews what would be booked, without booking, and leaves out the edited series' own bookings", async () => {
    getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.book"]));
    await book({ roomId, date: "2026-12-15", periods: [2] });
    getStaffUserMock.mockResolvedValue(teacher);
    const preview = async (seriesId?: string) => {
      const res = await PREVIEW(
        jsonRequest("/api/v1/rooms/series/preview", "POST", { roomId, date: "2026-12-01", periods: [2], recurrence: TUESDAYS, seriesId }),
      );
      return { status: res.status, body: await res.json() };
    };
    const expected = {
      status: 200,
      body: { booked: ["2026-12-01", "2026-12-08", "2026-12-22"], skipped: [{ date: "2026-12-15", reason: "booked" }] },
    };
    expect(await preview()).toEqual(expected);
    expect(await activeDates(2)).toEqual(["2026-12-15"]);
    const { body } = await bookSeries([2]);
    expect(await preview(body.seriesId)).toEqual(expected);
    expect((await preview()).body.booked).toEqual([]);
    getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.book"]));
    expect((await preview(body.seriesId)).status).toBe(403);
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

  const groupOn = async (date: string) =>
    (await testDb!.select().from(roomBookings).where(and(eq(roomBookings.roomId, roomId), eq(roomBookings.date, date), isNull(roomBookings.canceledAt))))[0].groupId;
  /** Real requests never share a millisecond; the frozen test clock would. */
  const tick = () => vi.setSystemTime(Date.now() + 5000);
  async function cancel(groupId: string, scope?: string) {
    tick();
    const url = `/api/v1/rooms/bookings/${groupId}${scope ? `?scope=${scope}` : ""}`;
    return DELETE(jsonRequest(url, "DELETE"), { params: Promise.resolve({ groupId }) });
  }
  async function edit(seriesId: string, update: Record<string, unknown>) {
    tick();
    const res = await PUT(jsonRequest(`/api/v1/rooms/series/${seriesId}`, "PUT", update), { params: Promise.resolve({ seriesId }) });
    return { status: res.status, body: (await res.json()) as SeriesBody };
  }
  const ruleOf = async (seriesId: string) =>
    GET_SERIES(jsonRequest(`/api/v1/rooms/series/${seriesId}`, "GET"), { params: Promise.resolve({ seriesId }) });

  describe("a date canceled on its own", () => {
    it("stays canceled through later edits, and the rule lists it", async () => {
      const { body } = await bookSeries([2]);
      await cancel(await groupOn("2026-12-15"));
      const edited = await edit(body.seriesId, { date: "2026-12-08", periods: [2, 3], recurrence: TUESDAYS });
      expect(edited.body).toMatchObject({ booked: ["2026-12-08", "2026-12-22"], skipped: [] });
      expect(await activeDates(3)).toEqual(["2026-12-08", "2026-12-22"]);
      expect((await (await ruleOf(body.seriesId)).json()).canceledDates).toEqual(["2026-12-15"]);
      await edit(body.seriesId, { date: "2026-12-08", periods: [4], recurrence: TUESDAYS });
      expect(await activeDates(4)).toEqual(["2026-12-08", "2026-12-22"]);
    });

    it("is not confused with dates an edit moved away from", async () => {
      const { body } = await bookSeries([2], { ...TUESDAYS, until: "2026-12-15" });
      const sundays = { days: [0], intervalWeeks: 1, until: "2026-12-15" };
      await edit(body.seriesId, { date: "2026-12-06", periods: [2], recurrence: sundays });
      expect(await activeDates(2)).toEqual(["2026-12-01", "2026-12-06", "2026-12-13"]);
      const back = await edit(body.seriesId, { date: "2026-12-08", periods: [2], recurrence: { ...TUESDAYS, until: "2026-12-15" } });
      expect(back.body.booked).toEqual(["2026-12-08", "2026-12-15"]);
    });
  });

  it("treats dates an older edit moved away from as moved, not canceled", async () => {
    const { body } = await bookSeries([2]);
    // Before edits stamped both sides alike, the new rows got the database clock, milliseconds earlier.
    const editedAt = new Date(Date.now() + 60_000);
    await testDb!.update(roomBookings).set({ canceledAt: editedAt }).where(eq(roomBookings.date, "2026-12-08"));
    await testDb!.insert(roomBookings).values({
      schoolId: testSchoolA, roomId, groupId: randomUUID(), date: "2026-12-09", period: 2, staffUserId: teacher.id,
      seriesId: body.seriesId, createdAt: new Date(editedAt.getTime() - 300),
    });
    const edited = await edit(body.seriesId, { date: "2026-12-08", periods: [2], recurrence: TUESDAYS });
    expect(edited.body.booked).toContain("2026-12-08");
  });

  describe("an edit and a cancel at the same moment", () => {
    const input = () => ({ roomId, date: "2026-12-08", periods: [2], recurrence: { ...TUESDAYS, days: [2, 3] } });

    it("never brings back the canceled date, nor reports a cancel that did nothing", async () => {
      const { body } = await bookSeries([2]);
      const groupId = await groupOn("2026-12-08");
      tick();
      const [, canceled] = await Promise.all([
        updateSeries({ ...teacher, schoolId: testSchoolA }, body.seriesId, input(), false),
        cancelBooking({ ...teacher, schoolId: testSchoolA }, groupId, false),
      ]);
      expect((await activeDates(2)).includes("2026-12-08")).toBe(!canceled);
    });

    it("books nothing under a series that was canceled meanwhile", async () => {
      const { body } = await bookSeries([2]);
      const groupId = await groupOn("2026-12-08");
      await Promise.all([
        cancelSeries({ ...teacher, schoolId: testSchoolA }, groupId, false, "series"),
        updateSeries({ ...teacher, schoolId: testSchoolA }, body.seriesId, input(), false),
      ]);
      expect(await activeDates(2)).toEqual([]);
    });
  });

  describe("cancel from here on", () => {
    it("keeps the earlier dates as a live series that ends before the opened date", async () => {
      const { body } = await bookSeries([2]);
      expect((await cancel(await groupOn("2026-12-15"), "following")).status).toBe(204);
      expect(await activeDates(2)).toEqual(["2026-12-01", "2026-12-08"]);
      const rule = (await (await ruleOf(body.seriesId)).json()) as { until: string };
      expect(rule.until).toBe("2026-12-14");
      const edited = await edit(body.seriesId, { date: "2026-12-08", periods: [3], recurrence: { ...TUESDAYS, until: rule.until } });
      expect(edited.status).toBe(200);
      expect(await activeDates(3)).toEqual(["2026-12-08"]);
    });

    it("lets a later edit extend the series over the dates it cut", async () => {
      const { body } = await bookSeries([2]);
      await cancel(await groupOn("2026-12-15"), "following");
      const edited = await edit(body.seriesId, { date: "2026-12-08", periods: [2], recurrence: TUESDAYS });
      expect(edited.body.booked).toEqual(["2026-12-08", "2026-12-15", "2026-12-22"]);
    });

    it("closes the series when no earlier date is left", async () => {
      const { body } = await bookSeries([2]);
      expect((await cancel(await groupOn("2026-12-01"), "following")).status).toBe(204);
      expect(await activeDates(2)).toEqual([]);
      expect((await ruleOf(body.seriesId)).status).toBe(404);
    });

    it("is refused to another user, allowed to a room manager, and unknown scopes are rejected", async () => {
      await bookSeries([2]);
      const groupId = await groupOn("2026-12-15");
      expect((await cancel(groupId, "everything")).status).toBe(400);
      getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.book"]));
      expect((await cancel(groupId, "following")).status).toBe(403);
      expect(await activeDates(2)).toHaveLength(4);
      getStaffUserMock.mockResolvedValue(await fx.staff("viewer", ["rooms.manage"]));
      expect((await cancel(groupId, "following")).status).toBe(204);
      expect(await activeDates(2)).toEqual(["2026-12-01", "2026-12-08"]);
    });
  });
});
