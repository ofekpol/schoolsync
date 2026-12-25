import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { getStaffUserByEmail, incrementLoginAttempts } from "@/lib/db/staff";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA } from "./setup";

const LOCK_THRESHOLD = 10;
const created: string[] = [];

async function insertStaff(attempts: number, lockedUntil: Date | null): Promise<string> {
  const id = randomUUID();
  created.push(id);
  await testDb!.insert(schema.staffUsers).values({
    id,
    schoolId: testSchoolA,
    email: `lockout-${id.slice(0, 8)}@test`,
    fullName: "Lockout Test",
    loginAttempts: attempts,
    lockedUntil,
  });
  return id;
}

async function readStaff(id: string) {
  const [row] = await testDb!.select().from(schema.staffUsers).where(eq(schema.staffUsers.id, id));
  return row;
}

afterAll(async () => {
  if (shouldSkip() || created.length === 0) return;
  for (const id of created) await testDb!.delete(schema.staffUsers).where(eq(schema.staffUsers.id, id));
});

describe.skipIf(skipIfNoTestDb)("login lockout counter", () => {
  it("counts every failure when they arrive in parallel", async () => {
    if (shouldSkip()) return;
    const id = await insertStaff(0, null);

    await Promise.all(Array.from({ length: LOCK_THRESHOLD }, () => incrementLoginAttempts(id)));

    const row = await readStaff(id);
    expect(row.loginAttempts).toBe(LOCK_THRESHOLD);
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it("starts a fresh count after a lock has expired", async () => {
    if (shouldSkip()) return;
    const id = await insertStaff(LOCK_THRESHOLD, new Date(Date.now() - 60_000));

    const attempts = await incrementLoginAttempts(id);

    const row = await readStaff(id);
    expect(attempts).toBe(1);
    expect(row.loginAttempts).toBe(1);
    expect(row.lockedUntil).toBeNull();
  });

  it("finds the locked account whatever the letter case of the typed email", async () => {
    if (shouldSkip()) return;
    const id = await insertStaff(LOCK_THRESHOLD, new Date(Date.now() + 60_000));
    const { email } = await readStaff(id);

    const found = await getStaffUserByEmail(email.toUpperCase());

    expect(found?.id).toBe(id);
  });

  it("finds an account that was stored with capital letters", async () => {
    if (shouldSkip()) return;
    const id = await insertStaff(0, null);
    const email = `Lockout-${id.slice(0, 8)}@Test`;
    await testDb!.update(schema.staffUsers).set({ email }).where(eq(schema.staffUsers.id, id));

    const found = await getStaffUserByEmail(email.toLowerCase());

    expect(found?.id).toBe(id);
  });
});
