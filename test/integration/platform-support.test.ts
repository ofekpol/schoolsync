import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { auditSupportAccess, ensureSupportStaff, getSupportStaffUser } from "@/lib/db/platform-support";
import { listStaffUsers, updateStaffUser } from "@/lib/db/staff";
import { isActiveStaffOfSchool } from "@/lib/profile/staff-labels";
import { createSubscription, getSubscriptionByToken } from "@/lib/ical/subscriptions";
import { testDb, testSchoolA, testSchoolB, shouldSkip, skipIfNoTestDb } from "./setup";

/** Platform admins act as each school's "EduSolutions support" row (migration 0031). */
describe.skipIf(skipIfNoTestDb)("platform support rows", () => {
  const lookalikeId = randomUUID();

  // Only this suite's rows: support rows of the two test schools and the lookalike.
  afterAll(async () => {
    if (shouldSkip()) return;
    const support = await testDb!
      .select({ id: schema.staffUsers.id })
      .from(schema.staffUsers)
      .where(
        and(
          eq(schema.staffUsers.isPlatformSupport, true),
          inArray(schema.staffUsers.schoolId, [testSchoolA, testSchoolB]),
        ),
      );
    const ids = [...support.map((row) => row.id), lookalikeId];
    await testDb!.transaction(async (tx) => {
      await tx.delete(schema.icalSubscriptions).where(inArray(schema.icalSubscriptions.staffUserId, ids));
      await tx.delete(schema.auditLog).where(inArray(schema.auditLog.actorStaffId, ids));
      await tx.delete(schema.staffUsers).where(inArray(schema.staffUsers.id, ids));
    });
  });

  it("creates one support row per school, also under concurrent enters", async () => {
    if (shouldSkip()) return;
    const [first, second] = await Promise.all([ensureSupportStaff(testSchoolA), ensureSupportStaff(testSchoolA)]);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(await ensureSupportStaff(testSchoolA)).toBe(first);
    const otherSchool = await ensureSupportStaff(testSchoolB);
    expect(otherSchool).not.toBe(first);
  });

  it("is not blocked by an ordinary staff row with a support-looking email", async () => {
    if (shouldSkip()) return;
    await testDb!.insert(schema.staffUsers).values({
      id: lookalikeId,
      schoolId: testSchoolB,
      email: `support+${randomUUID()}@edusolutions.invalid`,
      fullName: "Lookalike",
      role: "admin",
    });
    expect(await ensureSupportStaff(testSchoolB)).toBeTruthy();
  });

  it("returns null for unknown schools", async () => {
    if (shouldSkip()) return;
    expect(await ensureSupportStaff(randomUUID())).toBeNull();
  });

  it("resolves only in its own school", async () => {
    if (shouldSkip()) return;
    const id = (await ensureSupportStaff(testSchoolA))!;
    expect(await getSupportStaffUser(id, testSchoolA)).toMatchObject({ id, role: "admin", isPlatformSupport: true });
    expect(await getSupportStaffUser(id, testSchoolB)).toBeNull();
    expect(await getSupportStaffUser(lookalikeId, testSchoolB)).toBeNull();
  });

  it("is hidden from the school's staff list and cannot be managed or relabelled by it", async () => {
    if (shouldSkip()) return;
    const id = (await ensureSupportStaff(testSchoolA))!;
    expect((await listStaffUsers(testSchoolA)).some((row) => row.id === id)).toBe(false);
    await expect(updateStaffUser(testSchoolA, id, { role: "viewer" })).rejects.toMatchObject({ status: 404 });
    await expect(updateStaffUser(testSchoolA, id, { deactivated: true })).rejects.toMatchObject({ status: 404 });
    expect(await isActiveStaffOfSchool(testSchoolA, id)).toBe(false);
    const [row] = await testDb!.select().from(schema.staffUsers).where(eq(schema.staffUsers.id, id));
    expect(row).toMatchObject({ role: "admin", status: "active" });
  });

  it("never serves a calendar feed owned by a support row", async () => {
    if (shouldSkip()) return;
    const id = (await ensureSupportStaff(testSchoolA))!;
    const { token } = await createSubscription(testSchoolA, id, { grades: [], eventTypes: [] });
    expect(await getSubscriptionByToken(token)).toBeNull();
  });

  it("writes enter and exit to the school's audit log with the real actor", async () => {
    if (shouldSkip()) return;
    const id = (await ensureSupportStaff(testSchoolA))!;
    const actor = randomUUID();
    const session = { schoolId: testSchoolA, staffId: id, authUserId: actor, sid: randomUUID() };
    await auditSupportAccess(session, "platform_support_enter");
    await auditSupportAccess(session, "platform_support_exit");
    const rows = await testDb!
      .select({ action: schema.auditLog.action, payload: schema.auditLog.payload })
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.actorStaffId, id), eq(schema.auditLog.schoolId, testSchoolA)));
    expect(rows.map((row) => row.action).sort()).toEqual(["platform_support_enter", "platform_support_exit"]);
    expect(rows[0].payload).toEqual({ actorAuthId: actor, sid: session.sid });
  });
});
