import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { auditLog, staffUsers } from "@/lib/db/schema";
import { profileCategories, staffProfileOptions } from "@/lib/db/schema-profile";
import { roomBookings } from "@/lib/db/schema-rooms";
import type { ProfileCategory } from "@/lib/validations/profile";
import { RoomsFixture, jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({ getStaffUser: () => getStaffUserMock() }));

import { POST } from "@/app/api/v1/admin/staff/labels/route";
import { archiveCategory, createCategory } from "@/lib/profile/categories";
import { getStaffOptionIds } from "@/lib/profile/staff-labels";

const fx = new RoomsFixture(testSchoolA);
const fxB = new RoomsFixture(testSchoolB);

describe.skipIf(skipIfNoTestDb)("adding one label to several staff", () => {
  let role: ProfileCategory; // single choice: teacher may book rooms, aide may not
  let team: ProfileCategory; // several choices
  let hobby: ProfileCategory; // the person's own, required
  let admin: { id: string };
  let first: string;
  let second: string;

  const add = (optionId: string, staffIds: string[], query = "") =>
    POST(jsonRequest(`/l${query}`, "POST", { optionId, staffIds }));
  const held = async (id: string) => (await getStaffOptionIds(testSchoolA, id)).sort();
  const give = (staffUserId: string, ...ids: string[]) =>
    testDb!.insert(staffProfileOptions).values(ids.map((optionId) => ({ staffUserId, optionId, schoolId: testSchoolA })));
  const audits = () =>
    testDb!.select().from(auditLog).where(and(eq(auditLog.actorStaffId, admin.id), eq(auditLog.action, "staff.label_added")));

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
    const base = { required: false, adminAssigned: true };
    role = await createCategory(testSchoolA, {
      ...base, name: "תפקיד", multiSelect: false, options: [{ label: "מורה", permissions: ["rooms.book"] }, { label: "סייע" }],
    });
    team = await createCategory(testSchoolA, { ...base, name: "צוות", multiSelect: true, options: [{ label: "א" }, { label: "ב" }] });
    hobby = await createCategory(testSchoolA, { name: "תחביב", multiSelect: false, required: true, options: [{ label: "שחמט" }] });
    admin = await fx.staff("admin");
    first = (await fx.staff("viewer")).id;
    second = (await fx.staff("viewer")).id;
    getStaffUserMock.mockResolvedValue(admin);
  });
  afterAll(reset);

  it("adds it beside every other label, without completing profiles, one audit row per person changed", async () => {
    const [a, b] = team.options.map((o) => o.id);
    await give(first, a, hobby.options[0].id);
    await give(second, b);
    expect((await add(b, [first, second, first])).status).toBe(204);
    expect(await held(first)).toEqual([a, b, hobby.options[0].id].sort());
    expect(await held(second)).toEqual([b]);
    const [row] = await testDb!.select().from(staffUsers).where(eq(staffUsers.id, first));
    expect(row.profileCompletedAt).toBeNull();
    expect((await audits()).map((r) => r.targetId)).toEqual([first]);
  });

  it("replaces a single choice, asking first when that takes room rights away", async () => {
    const [teacher, aide] = role.options.map((o) => o.id);
    await give(first, teacher, team.options[0].id);
    const roomId = await fx.room();
    await testDb!.insert(roomBookings).values({
      schoolId: testSchoolA, roomId, groupId: crypto.randomUUID(), date: "2099-01-04", period: 1, staffUserId: first,
    });
    const asked = await add(aide, [first, second]);
    expect(asked.status).toBe(409);
    expect(await asked.json()).toEqual({ error: "room_access_loss", staffCount: 1, bookingCount: 1 });
    expect(await held(first)).toContain(teacher);
    expect(await held(second)).toEqual([]);

    expect((await add(aide, [first, second], "?confirmRoomAccessLoss=true")).status).toBe(204);
    expect(await held(first)).toEqual([aide, team.options[0].id].sort());
    expect(await held(second)).toEqual([aide]);
    const left = await testDb!.select().from(roomBookings).where(and(eq(roomBookings.staffUserId, first), isNull(roomBookings.canceledAt)));
    expect(left).toHaveLength(0);
  });

  it("refuses everyone when one person is deactivated, a support row or from another school", async () => {
    const outsider = (await fxB.staff("viewer")).id;
    const gone = (await fx.staff("viewer")).id;
    await testDb!.update(staffUsers).set({ status: "deactivated" }).where(eq(staffUsers.id, gone));
    const support = (await fx.staff("admin")).id;
    await testDb!.update(staffUsers).set({ isPlatformSupport: true }).where(eq(staffUsers.id, support));
    for (const bad of [outsider, gone, support]) {
      const res = await add(team.options[0].id, [first, bad]);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "unknown_staff" });
    }
    expect(await held(first)).toEqual([]);
  });

  it("refuses self-service, archived and other schools' options", async () => {
    const theirs = await createCategory(testSchoolB, { name: "זר", multiSelect: true, required: false, adminAssigned: true, options: [{ label: "ש" }] });
    await archiveCategory(testSchoolA, team.id);
    for (const option of [hobby.options[0].id, team.options[0].id, theirs.options[0].id]) {
      expect((await add(option, [first])).status).toBe(400);
    }
    expect(await held(first)).toEqual([]);
  });

  it("is for admins only, and needs at least one person", async () => {
    expect((await add(team.options[0].id, [])).status).toBe(400);
    getStaffUserMock.mockResolvedValue(await fx.staff("editor"));
    expect((await add(team.options[0].id, [first])).status).toBe(403);
    getStaffUserMock.mockResolvedValue(null);
    expect((await add(team.options[0].id, [first])).status).toBe(401);
    expect(await held(first)).toEqual([]);
  });
});
