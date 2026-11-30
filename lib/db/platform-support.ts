import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, rethrowWithDatabaseHint, withSchool } from "@/lib/db/client";
import { auditLog, schools, staffUsers } from "@/lib/db/schema";
import type { StaffUserRecord } from "@/lib/db/staff";

/**
 * Each school's "EduSolutions support" admin row, which platform admins act as
 * (migration 0031, docs/superpowers/plans/2026-11-30-platform-admin-enter-school.md).
 * It has no Supabase Auth user. Its email comes from its own random id, so no school
 * admin can pre-claim it; identity is the `is_platform_support` marker.
 */
const SUPPORT_NAME = "EduSolutions support";

/** The school's support row id, created on first use. Null for unknown or public demo schools. */
export async function ensureSupportStaff(schoolId: string): Promise<string | null> {
  try {
    const [school] = await db
      .select({ id: schools.id, demoExpiresAt: schools.demoExpiresAt })
      .from(schools)
      .where(eq(schools.id, schoolId))
      .limit(1);
    if (!school || school.demoExpiresAt) return null;
    const id = randomUUID();
    return await withSchool(schoolId, async (tx) => {
      // A concurrent enter that loses the partial-unique-index race inserts nothing; re-read below.
      await tx
        .insert(staffUsers)
        .values({
          id,
          schoolId,
          email: `support+${id}@edusolutions.invalid`,
          fullName: SUPPORT_NAME,
          role: "admin",
          status: "active",
          isPlatformSupport: true,
          profileCompletedAt: new Date(),
        })
        .onConflictDoNothing();
      const [row] = await tx
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(and(eq(staffUsers.schoolId, schoolId), eq(staffUsers.isPlatformSupport, true)))
        .limit(1);
      return row?.id ?? null;
    });
  } catch (error) {
    rethrowWithDatabaseHint(error, "Failed to prepare support staff");
  }
}

/**
 * The support row when it is this school's active admin support row; null otherwise.
 * An identity lookup like getStaffUserByAuthId: it joins `schools`, which `withSchool` cannot read,
 * and filters on the school id itself.
 */
export async function getSupportStaffUser(staffId: string, schoolId: string): Promise<StaffUserRecord | null> {
  const [row] = await db
    .select({
      id: staffUsers.id,
      schoolId: staffUsers.schoolId,
      schoolSlug: schools.slug,
      role: staffUsers.role,
      status: staffUsers.status,
      email: staffUsers.email,
      fullName: staffUsers.fullName,
      mustChangePassword: staffUsers.mustChangePassword,
      demoExpiresAt: schools.demoExpiresAt,
      profileCompletedAt: staffUsers.profileCompletedAt,
    })
    .from(staffUsers)
    .innerJoin(schools, eq(staffUsers.schoolId, schools.id))
    .where(
      and(
        eq(staffUsers.id, staffId),
        eq(staffUsers.schoolId, schoolId),
        eq(staffUsers.isPlatformSupport, true),
        eq(staffUsers.status, "active"),
        eq(staffUsers.role, "admin"),
      ),
    )
    .limit(1);
  return row ? { ...row, isPlatformSupport: true } : null;
}

/** Records a platform admin entering or leaving a school, attributed to the support row. */
export async function auditSupportAccess(
  session: { schoolId: string; staffId: string; authUserId: string; sid: string },
  action: "platform_support_enter" | "platform_support_exit",
): Promise<void> {
  const { schoolId, staffId, authUserId, sid } = session;
  await withSchool(schoolId, (tx) =>
    tx.insert(auditLog).values({
      schoolId,
      actorStaffId: staffId,
      action,
      targetTable: "staff_users",
      targetId: staffId,
      payload: { actorAuthId: authUserId, sid },
    }),
  );
}
