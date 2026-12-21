import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { staffUsers } from "@/lib/db/schema";
import { profileCategories, staffProfileOptions } from "@/lib/db/schema-profile";
import { roomBookingSeries, roomBookings } from "@/lib/db/schema-rooms";
import type { ProfileCategory } from "@/lib/validations/profile";
import { RoomsFixture, jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStaffUser: (...args: unknown[]) => getStaffUserMock(...args),
}));
const banMock = vi.fn(async () => ({ data: {}, error: null as { message: string } | null }));
vi.mock("@/lib/db/supabase-admin", () => ({
  supabaseAdmin: { auth: { admin: { updateUserById: () => banMock() } } },
}));

import { DELETE as archiveRoute, PUT as editRoute } from "@/app/api/v1/admin/categories/[id]/route";
import { PATCH as staffRoute } from "@/app/api/v1/admin/staff/[id]/route";
import { PUT as labelsRoute } from "@/app/api/v1/admin/staff/[id]/labels/route";
import { createCategory } from "@/lib/profile/categories";
import { bookRoom } from "@/lib/rooms/bookings";
import { bookSeries, updateSeries } from "@/lib/rooms/series";

const fx = new RoomsFixture(testSchoolA);
const fxB = new RoomsFixture(testSchoolB);
const CONFIRM = "?confirmRoomAccessLoss=true";
const loss = (staffCount: number, bookingCount: number) => ({ error: "room_access_loss", staffCount, bookingCount });

/** Every way an admin can take away the right to book must ask first, then free the rooms. */
describe.skipIf(skipIfNoTestDb)("staff losing the right to book rooms", () => {
  let category: ProfileCategory;
  let roomId: string;
  let teacher: string;
  let bystander: string;
  let nextPeriod: number;

  const option = (label: string) => category.options.find((o) => o.label === label)!.id;
  const hold = (staffUserId: string, optionId: string, schoolId = testSchoolA) =>
    testDb!.insert(staffProfileOptions).values({ staffUserId, optionId, schoolId });

  /** `periods` of one booking group on `date`. */
  async function book(staffUserId: string, date = "2099-01-04", periods = 1, seriesId?: string) {
    const groupId = randomUUID();
    await testDb!.insert(roomBookings).values(
      Array.from({ length: periods }, () => ({
        schoolId: testSchoolA, roomId, groupId, date, period: nextPeriod++, staffUserId, seriesId,
      })),
    );
  }
  async function series(staffUserId: string, until: string) {
    const [row] = await testDb!
      .insert(roomBookingSeries)
      .values({
        schoolId: testSchoolA, roomId, staffUserId, days: [0], intervalWeeks: 1, startDate: "2020-01-05", until, periods: [1],
      })
      .returning();
    return row.id;
  }
  const active = (staffUserId: string) =>
    testDb!.select().from(roomBookings).where(and(eq(roomBookings.staffUserId, staffUserId), isNull(roomBookings.canceledAt)));

  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const archive = (query = "", id = category.id) => archiveRoute(jsonRequest(`/c/${id}${query}`, "DELETE"), ctx(id));
  const edit = (patch: Partial<ProfileCategory>, query = "") =>
    editRoute(jsonRequest(`/c${query}`, "PUT", { ...category, ...patch }), ctx(category.id));
  const patchStaff = (id: string, body: object, query = "") => staffRoute(jsonRequest(`/s${query}`, "PATCH", body), ctx(id));
  const setLabels = (id: string, optionIds: string[], query = "") =>
    labelsRoute(jsonRequest(`/l${query}`, "PUT", { optionIds }), ctx(id));
  const without = (label: string) => ({ options: category.options.filter((o) => o.label !== label) });
  const withPermissions = (label: string, permissions: ProfileCategory["options"][number]["permissions"]) => ({
    options: category.options.map((o) => (o.label === label ? { ...o, permissions } : o)),
  });

  async function reset() {
    if (shouldSkip()) return;
    await fx.cleanup();
    await fxB.cleanup();
    await testDb!.delete(profileCategories).where(inArray(profileCategories.schoolId, [testSchoolA, testSchoolB]));
  }

  beforeEach(async () => {
    if (shouldSkip()) return;
    await reset();
    await fx.enableRooms();
    nextPeriod = 1;
    category = await createCategory(testSchoolA, {
      name: "תפקיד", multiSelect: true, required: false, adminAssigned: true,
      options: [
        { label: "מורה", permissions: ["rooms.book"] },
        { label: "רכז", permissions: ["rooms.manage"] },
        { label: "ספרן", permissions: ["rooms.book"] },
      ],
    });
    roomId = await fx.room();
    teacher = (await fx.staff("viewer")).id;
    bystander = (await fx.staff("viewer", ["rooms.book"])).id; // through another category
    await hold(teacher, option("מורה"));
    await book(teacher, "2099-01-04", 2);
    await book(teacher, "2099-01-11");
    await book(bystander);
    getStaffUserMock.mockReset();
    getStaffUserMock.mockResolvedValue(await fx.staff("admin"));
    banMock.mockClear();
  });
  afterEach(() => vi.useRealTimers());
  afterAll(reset);

  it("a preview says what a change would take away, and saves nothing either way", async () => {
    const PREVIEW = "?previewRoomAccessLoss=true";
    const archived = await archive(PREVIEW);
    expect(archived.status).toBe(409);
    expect(await archived.json()).toEqual(loss(1, 2));
    expect((await edit({ adminAssigned: false, options: category.options.map((o) => ({ ...o, permissions: [] })) }, PREVIEW)).status).toBe(409);
    expect((await edit({ name: "שם חדש" }, PREVIEW)).status).toBe(204);
    // Confirming inside a preview still saves nothing.
    expect((await archive(`${PREVIEW}&confirmRoomAccessLoss=true`)).status).toBe(409);
    const [row] = await testDb!.select().from(profileCategories).where(eq(profileCategories.id, category.id));
    expect(row).toMatchObject({ name: category.name, archivedAt: null, adminAssigned: true });
    expect(await active(teacher)).toHaveLength(3);
  });

  const PATHS: [string, (query?: string) => Promise<Response>][] = [
    ["archiving the category", (q) => archive(q)],
    ["removing the option", (q) => edit(without("מורה"), q)],
    ["unticking the permission", (q) => edit(withPermissions("מורה", []), q)],
    [
      "switching the category to self-service",
      (q) => edit({ adminAssigned: false, options: category.options.map((o) => ({ ...o, permissions: [] })) }, q),
    ],
    ["deactivating the person", (q) => patchStaff(teacher, { deactivated: true }, q)],
    ["taking the label off the person", (q) => setLabels(teacher, [], q)],
  ];

  describe.each(PATHS)("%s", (_name, act) => {
    it("answers 409 with the counts and changes nothing until confirmed", async () => {
      const res = await act();
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual(loss(1, 2));
      expect(await active(teacher)).toHaveLength(3);
      // Nothing was saved: asking again finds the same loss.
      expect((await act()).status).toBe(409);
      expect(banMock).not.toHaveBeenCalled();
    });

    it("once confirmed saves, cancels their future bookings and leaves everyone else's", async () => {
      const res = await act(CONFIRM);
      expect(res.ok).toBe(true);
      expect(await active(teacher)).toHaveLength(0);
      expect(await active(bystander)).toHaveLength(1);
    });

    it("warns about the lost permission even with no bookings", async () => {
      await testDb!.delete(roomBookings).where(eq(roomBookings.staffUserId, teacher));
      const res = await act();
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual(loss(1, 0));
    });

    it("does not ask in a school without the rooms service", async () => {
      await fx.enableRooms(false);
      expect((await act()).ok).toBe(true);
      expect(await active(teacher)).toHaveLength(3);
    });
  });

  it("does not ask when the person keeps the right through another option", async () => {
    await hold(teacher, option("ספרן"));
    expect((await edit(without("מורה"))).status).toBe(200);
    expect((await setLabels(teacher, [option("ספרן")])).status).toBe(204);
    expect(await active(teacher)).toHaveLength(3);
  });

  it("does not ask for an admin who also holds the label", async () => {
    await testDb!.update(staffUsers).set({ role: "admin" }).where(eq(staffUsers.id, teacher));
    expect((await archive()).status).toBe(204);
    expect(await active(teacher)).toHaveLength(3);
  });

  it("counts everyone affected by a category change", async () => {
    const librarian = (await fx.staff("viewer")).id;
    await hold(librarian, option("ספרן"));
    await book(librarian);
    expect(await (await archive()).json()).toEqual(loss(2, 3));
  });

  it("warns a manager drops to booking only, without touching their bookings", async () => {
    await hold(bystander, option("רכז"));
    const res = await edit(without("רכז"));
    expect(await res.json()).toEqual(loss(1, 0));
    expect((await edit(without("רכז"), CONFIRM)).status).toBe(200);
    expect(await active(bystander)).toHaveLength(1);
  });

  it("asks before turning an admin into a viewer, and says nothing when a label still lets them book", async () => {
    const admin = (await fx.staff("admin")).id;
    await book(admin);
    expect(await (await patchStaff(admin, { role: "viewer" })).json()).toEqual(loss(1, 1));
    await hold(admin, option("רכז"));
    expect((await patchStaff(admin, { role: "viewer" })).status).toBe(200);
    expect(await active(admin)).toHaveLength(1);
  });

  it("does not ask for staff edits that take nothing away", async () => {
    expect((await patchStaff(teacher, { fullName: "New Name", role: "editor" })).status).toBe(200);
    expect(await active(teacher)).toHaveLength(3);
  });

  it("closes the person's running series, not ended ones or another person's", async () => {
    const running = await series(teacher, "2099-06-01");
    const ended = await series(teacher, "2020-06-01");
    const other = await series(bystander, "2099-06-01");
    await book(teacher, "2099-01-18", 1, running);
    expect((await archive(CONFIRM)).status).toBe(204);
    const open = await testDb!.select({ id: roomBookingSeries.id }).from(roomBookingSeries).where(isNull(roomBookingSeries.canceledAt));
    const ids = open.map((row) => row.id);
    expect(ids).not.toContain(running);
    expect(ids).toEqual(expect.arrayContaining([ended, other]));
    expect(await active(teacher)).toHaveLength(0);
  });

  it("keeps past bookings, including today's periods that already ended", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T07:00:00Z")); // Tuesday 09:00: period 1 is over
    await fx.setWeek();
    await testDb!.delete(roomBookings).where(eq(roomBookings.staffUserId, teacher));
    nextPeriod = 1;
    await book(teacher, "2026-11-24");
    nextPeriod = 1;
    await book(teacher, "2026-12-01");
    await book(teacher, "2026-12-01");
    expect(await (await archive()).json()).toEqual(loss(1, 1));
    expect((await archive(CONFIRM)).status).toBe(204);
    expect((await active(teacher)).map((row) => `${row.date} ${row.period}`).sort()).toEqual(["2026-11-24 1", "2026-12-01 1"]);
  });

  it("rolls the cancellations back when the change itself fails", async () => {
    banMock.mockResolvedValueOnce({ data: {}, error: { message: "boom" } });
    await expect(patchStaff(teacher, { deactivated: true }, CONFIRM)).rejects.toThrow(/boom/);
    expect(await active(teacher)).toHaveLength(3);
  });

  it("two changes at once, each removing one of the person's two rights, cannot both slip through", async () => {
    await testDb!.delete(staffProfileOptions).where(eq(staffProfileOptions.staffUserId, teacher));
    const [one, two] = await Promise.all(["א", "ב"].map((name) =>
      createCategory(testSchoolA, {
        name, multiSelect: true, required: false, adminAssigned: true, options: [{ label: "x", permissions: ["rooms.book"] }],
      }),
    ));
    await hold(teacher, one.options[0].id);
    await hold(teacher, two.options[0].id);
    const statuses = (await Promise.all([archive("", one.id), archive("", two.id)])).map((res) => res.status);
    expect(statuses.sort()).toEqual([204, 409]);
  });

  // The route checks the permission before the booking's transaction; these calls start where that check ended.
  it("a booking that was already under way when the right was taken away is refused", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T07:00:00Z")); // a Tuesday
    await fx.setWeek();
    await fx.activeYear();
    const person = { ...(await fx.staff("viewer")), id: teacher };
    const one = { roomId, date: "2026-12-08", periods: [3] };
    const weekly = { date: "2026-12-08", periods: [4], recurrence: { days: [2], intervalWeeks: 1, until: "2026-12-22" } };
    expect(await bookRoom(person, one)).not.toBeNull();
    const booked = (await bookSeries(person, roomId, weekly))!;
    expect((await archive(CONFIRM)).status).toBe(204);
    const refused = { code: "no_permission" };
    await expect(bookRoom(person, one)).rejects.toMatchObject(refused);
    await expect(bookSeries(person, roomId, weekly)).rejects.toMatchObject(refused);
    // A manager editing a series books in its owner's name.
    await testDb!.update(roomBookingSeries).set({ canceledAt: null }).where(eq(roomBookingSeries.id, booked.seriesId));
    await expect(updateSeries(await fx.staff("admin"), booked.seriesId, weekly, true)).rejects.toMatchObject(refused);
    expect(await active(teacher)).toHaveLength(0);
  });

  it("a booking racing the change never outlives it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T07:00:00Z"));
    await fx.setWeek();
    await fx.activeYear();
    const person = { ...(await fx.staff("viewer")), id: teacher };
    await Promise.allSettled([
      ...[1, 2, 3, 4, 5, 6].map((period) => bookRoom(person, { roomId, date: "2026-12-08", periods: [period] })),
      archive(CONFIRM),
    ]);
    expect(await active(teacher)).toHaveLength(0);
  });

  it("an admin of another school finds nothing, confirmed or not", async () => {
    await fxB.enableRooms();
    getStaffUserMock.mockResolvedValue(await fxB.staff("admin"));
    for (const query of ["", CONFIRM]) {
      for (const [, act] of PATHS) expect((await act(query)).status).toBe(404);
    }
    expect(await active(teacher)).toHaveLength(3);
  });
});
