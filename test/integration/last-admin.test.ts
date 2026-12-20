import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { updateStaffUser } from "@/lib/db/staff";
import { testDb, skipIfNoTestDb, shouldSkip } from "./setup";

// A school of its own: the shared fixtures have many admins.
const schoolId = randomUUID();
const adminA = randomUUID();
const adminB = randomUUID();

async function role(id: string) {
  const [row] = await testDb!.select({ role: schema.staffUsers.role, status: schema.staffUsers.status })
    .from(schema.staffUsers).where(eq(schema.staffUsers.id, id));
  return row;
}

describe.skipIf(skipIfNoTestDb)("ADMIN: a school always keeps an active admin", () => {
  beforeAll(async () => {
    if (shouldSkip()) return;
    await testDb!.insert(schema.schools).values({ id: schoolId, slug: `last-admin-${schoolId.slice(0, 8)}`, name: "Last admin" });
    await testDb!.insert(schema.staffUsers).values([
      { id: adminA, schoolId, email: `a-${adminA}@test`, fullName: "A", role: "admin" },
      { id: adminB, schoolId, email: `b-${adminB}@test`, fullName: "B", role: "editor" },
    ]);
  });

  afterAll(async () => {
    if (shouldSkip()) return;
    await testDb!.delete(schema.staffUsers).where(eq(schema.staffUsers.schoolId, schoolId));
    await testDb!.delete(schema.schools).where(eq(schema.schools.id, schoolId));
  });

  it("refuses to demote the only admin", async () => {
    await expect(updateStaffUser(schoolId, adminA, { role: "editor" })).rejects.toMatchObject({ status: 409 });
    expect((await role(adminA)).role).toBe("admin");
  });

  it("refuses to deactivate the only admin", async () => {
    await expect(updateStaffUser(schoolId, adminA, { deactivated: true })).rejects.toMatchObject({ status: 409 });
    expect((await role(adminA)).status).toBe("active");
  });

  it("allows it once another active admin exists, but not both at once", async () => {
    await updateStaffUser(schoolId, adminB, { role: "admin" });
    const results = await Promise.allSettled([
      updateStaffUser(schoolId, adminA, { role: "editor" }),
      updateStaffUser(schoolId, adminB, { role: "editor" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const roles = [(await role(adminA)).role, (await role(adminB)).role];
    expect(roles).toContain("admin");
  });
});
