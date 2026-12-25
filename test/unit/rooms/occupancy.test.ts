import { describe, expect, it } from "vitest";
import { buildDay, filterDay, type DayFilter, type DayInput } from "@/lib/rooms/day";

const ME = "me";
const p = (period: number, start: string, end: string) => ({ period, start, end });

function input(overrides: Partial<DayInput> = {}): DayInput {
  return {
    date: "2026-12-01",
    week: { days: [{ day: 2, periods: [p(1, "08:00", "08:45"), p(2, "08:50", "09:35"), p(3, "09:40", "10:25"), p(4, "10:30", "11:15")] }] },
    rooms: [
      { id: "lab", name: "מעבדה 1", sortOrder: 2 },
      { id: "gym", name: "אולם", sortOrder: 1 },
      { id: "art", name: "אמנות", sortOrder: 2 },
    ],
    slots: [],
    releasedSlotIds: [],
    bookings: [],
    ...overrides,
  };
}

const states = (day: ReturnType<typeof buildDay>, roomId: string) =>
  day.rooms.find((r) => r.id === roomId)!.cells.map((c) => c.state);

describe("buildDay", () => {
  it("orders rooms by sort order, then name", () => {
    expect(buildDay(input(), {}, ME).rooms.map((r) => r.id)).toEqual(["gym", "art", "lab"]);
  });

  it("shows weekly slots, released slots as free, and bookings", () => {
    const day = buildDay(
      input({
        slots: [
          { id: "s1", roomId: "lab", period: 1, label: "ז1", staffName: "דנה" },
          { id: "s2", roomId: "lab", period: 2, label: "ח2", staffName: null },
        ],
        releasedSlotIds: ["s2"],
        bookings: [{ roomId: "lab", groupId: "g1", period: 3, staffUserId: ME, staffName: "אני", note: "מבחן", canceled: false }],
      }),
      {},
      ME,
    );
    const lab = day.rooms.find((r) => r.id === "lab")!;
    expect(lab.cells).toEqual([
      { period: 1, state: "weekly", slotId: "s1", label: "ז1", staffName: "דנה", over: false },
      { period: 2, state: "free", released: true, over: false },
      { period: 3, state: "booked", groupId: "g1", seriesId: null, staffName: "אני", note: "מבחן", mine: true, over: false },
      { period: 4, state: "free", released: false, over: false },
    ]);
    expect(day.periods.map((x) => x.period)).toEqual([1, 2, 3, 4]);
  });

  it("treats a canceled booking as free", () => {
    const day = buildDay(
      input({ bookings: [{ roomId: "gym", groupId: "g", period: 1, staffUserId: "x", staffName: "x", note: null, canceled: true }] }),
      {},
      ME,
    );
    expect(states(day, "gym")[0]).toBe("free");
  });

  it("freeOnly with periods keeps rooms free in every one of them", () => {
    const day = buildDay(
      input({
        bookings: [{ roomId: "gym", groupId: "g", period: 4, staffUserId: "x", staffName: "x", note: null, canceled: false }],
        slots: [{ id: "s", roomId: "art", period: 3, label: "ט", staffName: null }],
      }),
      { periods: [3, 4], freeOnly: true },
      ME,
    );
    expect(day.rooms.map((r) => r.id)).toEqual(["lab"]);
    expect(day.periods.map((x) => x.period)).toEqual([3, 4]);
  });

  it("matches q as a case-insensitive substring", () => {
    expect(buildDay(input(), { q: "מעב" }, ME).rooms.map((r) => r.id)).toEqual(["lab"]);
    expect(buildDay(input({ rooms: [{ id: "x", name: "Lab A", sortOrder: 0 }] }), { q: "lab" }, ME).rooms).toHaveLength(1);
  });

  it("mine keeps rooms where the caller holds a booking that day", () => {
    const day = buildDay(
      input({ bookings: [{ roomId: "art", groupId: "g", period: 2, staffUserId: ME, staffName: "אני", note: null, canceled: false }] }),
      { mine: true },
      ME,
    );
    expect(day.rooms.map((r) => r.id)).toEqual(["art"]);
  });

  it("has no periods on a day the school does not meet", () => {
    const day = buildDay(input({ date: "2026-12-05" }), {}, ME);
    expect(day.periods).toEqual([]);
    expect(day.rooms.every((r) => r.cells.length === 0)).toBe(true);
  });

  it("marks periods that already ended, and every period of a past date, and they are not free", () => {
    const now = { date: "2026-12-01", time: "09:00" };
    const today = buildDay(input(), {}, ME, now);
    expect(today.rooms[0].cells.map((c) => c.over)).toEqual([true, false, false, false]);
    expect(buildDay(input(), { freeOnly: true, periods: [1] }, ME, now).rooms).toEqual([]);
    const past = buildDay(input(), {}, ME, { date: "2026-12-02", time: "07:00" });
    expect(past.rooms[0].cells.every((c) => c.over)).toBe(true);
    expect(buildDay(input(), {}, ME, { date: "2026-11-30", time: "23:00" }).rooms[0].cells.some((c) => c.over)).toBe(false);
  });

  it("finds rooms by the stem of a Hebrew word (מעבדה finds מעבדת מדעים)", () => {
    const rooms = [{ id: "x", name: "מעבדת מדעים", sortOrder: 0 }, { id: "y", name: "אולם", sortOrder: 1 }];
    expect(buildDay(input({ rooms }), { q: "מעבדה" }, ME).rooms.map((r) => r.id)).toEqual(["x"]);
    expect(buildDay(input({ rooms }), { q: "מדע" }, ME).rooms.map((r) => r.id)).toEqual(["x"]);
  });
});

describe("filterDay", () => {
  const full = input({
    bookings: [{ roomId: "art", groupId: "g", period: 2, staffUserId: ME, staffName: "אני", note: null, canceled: false }],
    slots: [{ id: "s1", roomId: "gym", period: 3, label: "ז1", staffName: null }],
  });
  const filters: DayFilter[] = [
    {},
    { periods: [3] },
    { periods: [2, 3], freeOnly: true },
    { freeOnly: true },
    { mine: true },
    { q: "אמנ" },
    { periods: [9] },
  ];

  it.each(filters)("filtering the full day on the client matches the server filter (%o)", (filter) => {
    const now = { date: "2026-12-01", time: "08:50" };
    expect(filterDay(buildDay(full, {}, ME, now), filter)).toEqual(buildDay(full, filter, ME, now));
  });

  // Expected values are written out: buildDay calls filterDay, so comparing the two cannot catch a filter bug.
  const taken = (roomId: string, period: number, staffUserId = "x") =>
    ({ roomId, groupId: `${roomId}${period}`, period, staffUserId, staffName: "x", note: null, canceled: false });
  const roomIds = (filter: DayFilter, bookings: DayInput["bookings"] = []) =>
    filterDay(buildDay(input({ bookings }), {}, ME), filter).rooms.map((r) => r.id);

  it("mine leaves out rooms booked only by someone else", () => {
    expect(roomIds({ mine: true }, [taken("gym", 1), taken("art", 2, ME)])).toEqual(["art"]);
  });

  it("freeOnly without periods keeps a partly free room and drops a fully booked one", () => {
    const bookings = [...[1, 2, 3, 4].map((period) => taken("gym", period)), taken("art", 1)];
    expect(roomIds({ freeOnly: true }, bookings)).toEqual(["art", "lab"]);
  });

  it("keeps only the chosen periods' cells in every room", () => {
    const day = filterDay(buildDay(input(), {}, ME), { periods: [2] });
    expect(day.rooms.map((r) => r.cells.map((c) => c.period))).toEqual([[2], [2], [2]]);
  });

  it("freeOnly finds no room for a period that does not exist that day", () => {
    expect(roomIds({ periods: [9], freeOnly: true })).toEqual([]);
  });
});
