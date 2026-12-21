import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { auditLog, staffUsers } from "@/lib/db/schema";
import { profileCategories, staffProfileOptions } from "@/lib/db/schema-profile";
import { roomBookings } from "@/lib/db/schema-rooms";
import type { StaffUserRecord } from "@/lib/db/staff";
import { MAX_CATEGORIES, type ProfileCategory } from "@/lib/validations/profile";
import { RoomsFixture, jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStaffUser: (...args: unknown[]) => getStaffUserMock(...args),
}));

import { POST } from "@/app/api/v1/admin/categories/[id]/restore/route";
import { archiveCategory, createCategory, listArchivedCategories, listCategories } from "@/lib/profile/categories";
import { hasPermission } from "@/lib/permissions";

const fx = new RoomsFixture(testSchoolA);
const fxB = new RoomsFixture(testSchoolB);
const ROLE = {
  name: "תפקיד", multiSelect: true, required: false, adminAssigned: true,
  options: [{ label: "מורה", permissions: ["rooms.book" as const] }],
};

describe.skipIf(skipIfNoTestDb)("restoring an archived category", () => {
  let category: ProfileCategory;
  let admin: StaffUserRecord;
  let teacher: StaffUserRecord;

  const restore = (id = category.id) =>
    POST(jsonRequest(`/api/v1/admin/categories/${id}/restore`, "POST"), { params: Promise.resolve({ id }) });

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
    category = await createCategory(testSchoolA, ROLE);
    teacher = await fx.staff("viewer");
    admin = await fx.staff("admin");
    await testDb!
      .insert(staffProfileOptions)
      .values({ staffUserId: teacher.id, optionId: category.options[0].id, schoolId: testSchoolA });
    getStaffUserMock.mockReset();
    getStaffUserMock.mockResolvedValue(admin);
    await archiveCategory(testSchoolA, category.id, admin.id);
  });
  afterAll(reset);

  it("lists archived categories with how many active staff get them back", async () => {
    const gone = await fx.staff("viewer");
    await testDb!
      .insert(staffProfileOptions)
      .values({ staffUserId: gone.id, optionId: category.options[0].id, schoolId: testSchoolA });
    await testDb!.update(staffUsers).set({ status: "deactivated" }).where(eq(staffUsers.id, gone.id));
    expect(await listArchivedCategories(testSchoolA)).toEqual([
      { id: category.id, name: "תפקיד", options: [expect.objectContaining({ label: "מורה", permissions: ["rooms.book"] })], holderCount: 1 },
    ]);
    expect(await listArchivedCategories(testSchoolB)).toEqual([]);
  });

  it("brings back the category at the end of the list, with labels and permissions, and audits it", async () => {
    await createCategory(testSchoolA, { ...ROLE, name: "אחר" });
    expect(await hasPermission(teacher, "rooms.book")).toBe(false);
    const res = await restore();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: category.id, name: "תפקיד", options: [{ label: "מורה" }] });
    expect(await hasPermission(teacher, "rooms.book")).toBe(true);
    expect((await listCategories(testSchoolA)).map((c) => c.name)).toEqual(["אחר", "תפקיד"]);
    expect(await listArchivedCategories(testSchoolA)).toEqual([]);
    const [entry] = await testDb!.select().from(auditLog).where(eq(auditLog.targetId, category.id));
    expect(entry).toMatchObject({
      schoolId: testSchoolA, actorStaffId: admin.id, action: "profile_category.restored", targetTable: "profile_categories",
      payload: { name: "תפקיד", holderIds: [teacher.id] },
    });
  });

  it("does not revive bookings that were canceled with the archive", async () => {
    await restore();
    const roomId = await fx.room();
    await testDb!.insert(roomBookings).values({
      schoolId: testSchoolA, roomId, groupId: category.id, date: "2099-01-04", period: 1, staffUserId: teacher.id,
    });
    await archiveCategory(testSchoolA, category.id, admin.id);
    expect((await restore()).status).toBe(200);
    const active = await testDb!
      .select()
      .from(roomBookings)
      .where(and(eq(roomBookings.staffUserId, teacher.id), isNull(roomBookings.canceledAt)));
    expect(active).toHaveLength(0);
  });

  it("409 while an active category uses the name", async () => {
    await createCategory(testSchoolA, ROLE);
    const res = await restore();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "duplicate_name" });
    expect(await listArchivedCategories(testSchoolA)).toHaveLength(1);
  });

  it("422 at the category limit", async () => {
    await testDb!.insert(profileCategories).values(
      Array.from({ length: MAX_CATEGORIES }, (_, i) => ({ schoolId: testSchoolA, name: `c${i}` })),
    );
    const res = await restore();
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "limit_reached" });
  });

  it("404 for an active category and for another school's admin", async () => {
    await restore();
    expect((await restore()).status).toBe(404);
    await archiveCategory(testSchoolA, category.id, admin.id);
    getStaffUserMock.mockResolvedValue(await fxB.staff("admin"));
    expect((await restore()).status).toBe(404);
    expect(await listArchivedCategories(testSchoolA)).toHaveLength(1);
  });
});
