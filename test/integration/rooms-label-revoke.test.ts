import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { profileCategories, profileCategoryOptions, staffProfileOptions } from "@/lib/db/schema-profile";
import { roomBookings } from "@/lib/db/schema-rooms";
import { RoomsFixture, jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStaffUser: (...args: unknown[]) => getStaffUserMock(...args),
}));

import { PUT } from "@/app/api/v1/admin/staff/[id]/labels/route";

const fx = new RoomsFixture(testSchoolA);

/** Taking away someone's last booking label while they hold future bookings needs the admin's say. */
describe.skipIf(skipIfNoTestDb)("removing a booking label from someone with future bookings", () => {
  let teacherId: string;
  let teacherOption: string;
  let categoryId: string;

  beforeEach(async () => {
    if (shouldSkip()) return;
    await fx.cleanup();
    if (categoryId) await testDb!.delete(profileCategories).where(eq(profileCategories.id, categoryId));
    await fx.enableRooms();
    const [category] = await testDb!
      .insert(profileCategories)
      .values({ schoolId: testSchoolA, name: `revoke-${randomUUID()}`, adminAssigned: true })
      .returning();
    categoryId = category.id;
    const [option] = await testDb!
      .insert(profileCategoryOptions)
      .values({ schoolId: testSchoolA, categoryId, label: "מורה", permissions: ["rooms.book"] })
      .returning();
    teacherOption = option.id;
    teacherId = (await fx.staff("viewer")).id;
    await testDb!.insert(staffProfileOptions).values({ staffUserId: teacherId, optionId: teacherOption, schoolId: testSchoolA });
    const roomId = await fx.room();
    await testDb!.insert(roomBookings).values([
      { schoolId: testSchoolA, roomId, groupId: randomUUID(), date: "2099-01-04", period: 1, staffUserId: teacherId },
      { schoolId: testSchoolA, roomId, groupId: randomUUID(), date: "2099-01-05", period: 2, staffUserId: teacherId },
    ]);
    getStaffUserMock.mockReset();
    getStaffUserMock.mockResolvedValue(await fx.staff("admin"));
  });
  afterAll(async () => {
    if (shouldSkip()) return;
    await fx.cleanup();
    if (categoryId) await testDb!.delete(profileCategories).where(eq(profileCategories.id, categoryId));
  });

  const put = (body: object) => PUT(jsonRequest(`/api/v1/admin/staff/${teacherId}/labels`, "PUT", body), {
    params: Promise.resolve({ id: teacherId }),
  });
  const active = () =>
    testDb!.select().from(roomBookings).where(and(eq(roomBookings.staffUserId, teacherId), isNull(roomBookings.canceledAt)));

  it("refuses with the number of future bookings, and changes nothing", async () => {
    const res = await put({ optionIds: [] });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "future_bookings", count: 2 });
    expect(await active()).toHaveLength(2);
    const labels = await testDb!.select().from(staffProfileOptions).where(eq(staffProfileOptions.staffUserId, teacherId));
    expect(labels).toHaveLength(1);
  });

  it("with the admin's confirmation removes the label and cancels those bookings", async () => {
    const res = await put({ optionIds: [], cancelFutureBookings: true });
    expect(res.status).toBe(204);
    expect(await active()).toHaveLength(0);
  });

  it("does not ask when the person keeps booking rights", async () => {
    expect((await put({ optionIds: [teacherOption] })).status).toBe(204);
    expect(await active()).toHaveLength(2);
  });
});
