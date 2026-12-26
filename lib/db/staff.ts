import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, withSchool } from "@/lib/db/client";
import { supabaseAdmin } from "@/lib/db/supabase-admin";
import { DEACTIVATED_BAN_DURATION } from "@/lib/db/ban-deactivated";
import { withRoomAccessCheck } from "@/lib/rooms/access-loss";
import { editorScopes, icalSubscriptions, schools, staffUsers } from "@/lib/db/schema";

export interface StaffUserRecord {
  id: string;
  schoolId: string | null;
  schoolSlug?: string | null;
  role: "editor" | "admin" | "viewer";
  status: "pending" | "active" | "deactivated";
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  /** Set only for public demo schools; non-null means every outbound action is disabled. */
  demoExpiresAt?: Date | null;
  /** When the staff member first saved their profile labels; null = never (lib/profile/gate.ts). */
  profileCompletedAt?: Date | null;
  /** True while a platform admin acts as this school's support row (lib/db/platform-support.ts). */
  isPlatformSupport?: boolean;
  /** The acting session id the banner sends back on writes (lib/auth/act-session.ts). */
  actingSessionId?: string;
  /** The verified platform admin behind an acting session, for audit payloads. */
  actingAuthUserId?: string;
}

/**
 * Looks up a staff_users row by Supabase auth.users.id (which equals staff_users.id by FK).
 *
 * This lookup uses the service-role `db` connection because we do not yet know `schoolId`
 * and therefore cannot call `withSchool()`. The query is by primary key, so the cross-school
 * surface area is minimal — the caller still must pass `schoolId` into `withSchool` for any
 * subsequent school-scoped query.
 *
 * Lives in `lib/db/` so the ESLint rule banning supabaseAdmin / raw service-role queries
 * outside `lib/db/` is preserved (CLAUDE.md "Multi-Tenancy (Critical)").
 */
export async function getStaffUserByAuthId(authId: string): Promise<StaffUserRecord | null> {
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
    .leftJoin(schools, eq(staffUsers.schoolId, schools.id))
    .where(eq(staffUsers.id, authId))
    .limit(1);

  if (!row) return null;
  return row as StaffUserRecord;
}

export async function createStaffUserFromInvite(params: {
  authUserId: string;
  schoolId: string;
  email: string;
  fullName: string;
  role: "editor" | "admin" | "viewer";
  gradeScopes?: number[];
  eventTypeScopes?: string[];
}): Promise<{ id: string }> {
  await withSchool(params.schoolId, async (tx) => {
    await tx.insert(staffUsers).values({
      id: params.authUserId,
      schoolId: params.schoolId,
      email: params.email,
      fullName: params.fullName,
      role: params.role,
      status: "active",
    });

    const scopeRows: Array<{
      staffUserId: string;
      schoolId: string;
      scopeKind: "grade" | "event_type";
      scopeValue: string;
    }> = [
      ...(params.gradeScopes ?? []).map((g) => ({
        staffUserId: params.authUserId,
        schoolId: params.schoolId,
        scopeKind: "grade" as const,
        scopeValue: String(g),
      })),
      ...(params.eventTypeScopes ?? []).map((k) => ({
        staffUserId: params.authUserId,
        schoolId: params.schoolId,
        scopeKind: "event_type" as const,
        scopeValue: k,
      })),
    ];

    if (scopeRows.length > 0) {
      await tx.insert(editorScopes).values(scopeRows);
    }
  });

  return { id: params.authUserId };
}

/** Builds editor_scopes insert rows for a staff user. Shared by direct creation. */
function buildScopeRows(
  staffUserId: string,
  schoolId: string,
  gradeScopes?: number[],
  eventTypeScopes?: string[],
): Array<{
  staffUserId: string;
  schoolId: string;
  scopeKind: "grade" | "event_type";
  scopeValue: string;
}> {
  return [
    ...(gradeScopes ?? []).map((g) => ({
      staffUserId,
      schoolId,
      scopeKind: "grade" as const,
      scopeValue: String(g),
    })),
    ...(eventTypeScopes ?? []).map((k) => ({
      staffUserId,
      schoolId,
      scopeKind: "event_type" as const,
      scopeValue: k,
    })),
  ];
}

/**
 * Creates an active staff user directly (admin-add-by-email flow), skipping the
 * invite-link step. Checks for an existing `staff_users` row by email first (email
 * is a global unique constraint, not scoped per-school), then creates the Supabase
 * Auth user with `params.password` (email_confirm: true so no confirmation email is
 * required), then the staff_users + editor_scopes rows. mustChangePassword is always
 * true — the caller-supplied password is a temporary one the admin relays to the
 * user out of band.
 * Rolls back the auth user if the DB write fails, to avoid an orphaned login.
 */
export async function createStaffUserDirect(params: {
  schoolId: string;
  email: string;
  fullName: string;
  role: "editor" | "admin" | "viewer";
  password: string;
  gradeScopes?: number[];
  eventTypeScopes?: string[];
}): Promise<{ id: string }> {
  // Pre-check BEFORE creating the Supabase Auth user: staff_users.email is a global
  // unique constraint (not scoped per-school), so without this check a duplicate
  // email would create an orphaned auth user carrying a temp password the admin
  // now knows — and that email could later resolve (via the signin fallback lookup
  // in lib/auth/session.ts / app/api/v1/auth/signin/route.ts) to a DIFFERENT
  // school's pre-existing staff row, granting a cross-tenant session. Closing the
  // window at the root is safer than relying on the rollback below.
  const existing = await getStaffUserByEmail(params.email);
  if (existing) {
    throw new Error(`email already registered: ${params.email}`);
  }

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: params.email,
    password: params.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`createUser ${params.email}: ${error?.message ?? "unknown"}`);
  }
  const authUserId = data.user.id;

  try {
    await withSchool(params.schoolId, async (tx) => {
      await tx.insert(staffUsers).values({
        id: authUserId,
        schoolId: params.schoolId,
        email: params.email,
        fullName: params.fullName,
        role: params.role,
        status: "active",
        mustChangePassword: true,
      });

      const scopeRows = buildScopeRows(authUserId, params.schoolId, params.gradeScopes, params.eventTypeScopes);
      if (scopeRows.length > 0) {
        await tx.insert(editorScopes).values(scopeRows);
      }
    });
  } catch (dbError) {
    // best effort rollback — DB write failed, so nothing else references this auth user
    await supabaseAdmin.auth.admin.deleteUser(authUserId).catch((rollbackError) => {
      console.error(
        `createStaffUserDirect rollback failed for auth user ${authUserId} (${params.email}):`,
        rollbackError,
      );
    });
    throw dbError;
  }

  return { id: authUserId };
}

/**
 * Refuses (409 last_admin) a change that would leave the school with no active admin.
 * Locks the active admin rows, so two admins demoting each other at once can't both pass.
 */
async function assertKeepsAnAdmin(
  tx: Parameters<Parameters<typeof withSchool>[1]>[0],
  staffUserId: string,
  fields: { role?: "editor" | "admin" | "viewer"; deactivated?: boolean },
): Promise<void> {
  const losesAdmin = fields.deactivated === true || (fields.role !== undefined && fields.role !== "admin");
  if (!losesAdmin) return;
  const admins = await tx
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(and(eq(staffUsers.role, "admin"), eq(staffUsers.status, "active"), eq(staffUsers.isPlatformSupport, false)))
    .for("update");
  const isActiveAdmin = admins.some((admin) => admin.id === staffUserId);
  if (isActiveAdmin && admins.length === 1) {
    throw new Response(null, { status: 409, statusText: "last_admin" });
  }
}

/**
 * Updates a staff user's fields.
 * If deactivated=true, sets deactivated_at and revokes all sessions via supabaseAdmin.
 * `confirmedBy`: see withRoomAccessCheck (deactivation and demotion can take room permissions away).
 */
export async function updateStaffUser(
  schoolId: string,
  staffUserId: string,
  fields: {
    fullName?: string;
    role?: "editor" | "admin" | "viewer";
    deactivated?: boolean;
    gradeScopes?: number[];
    eventTypeScopes?: string[];
  },
  confirmedBy?: string,
): Promise<void> {
  await withRoomAccessCheck(schoolId, confirmedBy, async (tx) => {
    // RLS hides other schools' staff. Bail before the scope rewrite and the
    // service-role ban below, which RLS does not protect.
    const [target] = await tx
      .select({ id: staffUsers.id })
      .from(staffUsers)
      // Support rows (migration 0031) are never managed by the school.
      .where(and(eq(staffUsers.id, staffUserId), eq(staffUsers.isPlatformSupport, false)))
      .limit(1);
    if (!target) throw new Response(null, { status: 404, statusText: "Not found" });
    await assertKeepsAnAdmin(tx, staffUserId, fields);

    const updates: Partial<{
      fullName: string;
      role: "editor" | "admin" | "viewer";
      status: "pending" | "active" | "deactivated";
      deactivatedAt: Date | null;
    }> = {};
    if (fields.fullName !== undefined) updates.fullName = fields.fullName;
    if (fields.role !== undefined) updates.role = fields.role;
    if (fields.deactivated) {
      updates.deactivatedAt = new Date();
      updates.status = "deactivated";
    } else if (fields.deactivated === false) {
      updates.deactivatedAt = null;
      updates.status = "active";
    }

    if (Object.keys(updates).length > 0) {
      await tx.update(staffUsers).set(updates).where(eq(staffUsers.id, staffUserId));
    }

    const shouldRewriteScopes =
      fields.gradeScopes !== undefined ||
      fields.eventTypeScopes !== undefined ||
      fields.role === "admin" ||
      fields.role === "viewer";

    if (shouldRewriteScopes) {
      await tx.delete(editorScopes).where(eq(editorScopes.staffUserId, staffUserId));

      if (fields.role === undefined || fields.role === "editor") {
        const gradeRows = (fields.gradeScopes ?? []).map((g) => ({
          staffUserId,
          schoolId,
          scopeKind: "grade" as const,
          scopeValue: String(g),
        }));
        const etRows = (fields.eventTypeScopes ?? []).map((k) => ({
          staffUserId,
          schoolId,
          scopeKind: "event_type" as const,
          scopeValue: k,
        }));
        const all = [...gradeRows, ...etRows];
        if (all.length > 0) await tx.insert(editorScopes).values(all);
      }
    }

    if (fields.deactivated) {
      await tx
        .update(icalSubscriptions)
        .set({ revokedAt: new Date() })
        .where(and(eq(icalSubscriptions.staffUserId, staffUserId), isNull(icalSubscriptions.revokedAt)));
    }
  }, async () => {
    // Last step inside the tx, so a failed ban rolls the status change back.
    if (fields.deactivated === undefined) return;
    const { error } = await supabaseAdmin.auth.admin.updateUserById(staffUserId, {
      ban_duration: fields.deactivated ? DEACTIVATED_BAN_DURATION : "none",
    });
    if (error) throw new Error(`ban update for ${staffUserId}: ${error.message}`);
  });
}

/** Ignores letter case, as Supabase Auth does; otherwise "Name@x" would skip name@x's lockout. */
export async function getStaffUserByEmail(
  email: string,
): Promise<{ id: string; status: "pending" | "active" | "deactivated"; loginAttempts: number; lockedUntil: Date | null } | null> {
  const [row] = await db
    .select({
      id: staffUsers.id,
      status: staffUsers.status,
      loginAttempts: staffUsers.loginAttempts,
      lockedUntil: staffUsers.lockedUntil,
    })
    .from(staffUsers)
    .where(eq(sql`lower(${staffUsers.email})`, email.toLowerCase()))
    .limit(1);
  return row ?? null;
}

const LOCK_AFTER_ATTEMPTS = 10;

/**
 * Records one failed sign-in and returns the new count. One SQL statement, so parallel
 * failures all count. An expired lock starts a fresh count instead of re-locking on the
 * next typo.
 */
export async function incrementLoginAttempts(staffUserId: string): Promise<number> {
  const next = sql`(case when ${staffUsers.lockedUntil} <= now() then 1 else ${staffUsers.loginAttempts} + 1 end)`;
  const [row] = await db
    .update(staffUsers)
    .set({
      loginAttempts: next,
      lockedUntil: sql`case when ${next} >= ${LOCK_AFTER_ATTEMPTS} then now() + interval '15 minutes' else null end`,
    })
    .where(eq(staffUsers.id, staffUserId))
    .returning({ loginAttempts: staffUsers.loginAttempts });
  return row?.loginAttempts ?? 0;
}

export async function resetLoginAttempts(staffUserId: string): Promise<void> {
  await db
    .update(staffUsers)
    .set({ loginAttempts: 0, lockedUntil: null })
    .where(eq(staffUsers.id, staffUserId));
}

/**
 * Lists all staff users for a school, ordered by creation date.
 * Uses withSchool so RLS filters to the correct school.
 */
export async function listStaffUsers(
  schoolId: string,
): Promise<
  Array<{
    id: string;
    email: string;
    fullName: string;
    role: "editor" | "admin" | "viewer";
    deactivatedAt: Date | null;
    status: "pending" | "active" | "deactivated";
    gradeScopes: number[];
    eventTypeScopes: string[];
  }>
> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({
        id: staffUsers.id,
        email: staffUsers.email,
        fullName: staffUsers.fullName,
        role: staffUsers.role,
        deactivatedAt: staffUsers.deactivatedAt,
        status: staffUsers.status,
      })
      .from(staffUsers)
      .where(eq(staffUsers.isPlatformSupport, false))
      .orderBy(asc(staffUsers.createdAt), asc(staffUsers.id));

    if (rows.length === 0) return [];

    const scopes = await tx
      .select({
        staffUserId: editorScopes.staffUserId,
        scopeKind: editorScopes.scopeKind,
        scopeValue: editorScopes.scopeValue,
      })
      .from(editorScopes)
      .where(
        inArray(
          editorScopes.staffUserId,
          rows.map((row) => row.id),
        ),
      );

    const scopesByStaff = new Map<string, { gradeScopes: number[]; eventTypeScopes: string[] }>();
    for (const row of rows) {
      scopesByStaff.set(row.id, { gradeScopes: [], eventTypeScopes: [] });
    }
    for (const scope of scopes) {
      const target = scopesByStaff.get(scope.staffUserId);
      if (!target) continue;
      if (scope.scopeKind === "grade") target.gradeScopes.push(Number(scope.scopeValue));
      if (scope.scopeKind === "event_type") target.eventTypeScopes.push(scope.scopeValue);
    }

    return rows.map((row) => ({
      ...row,
      gradeScopes: scopesByStaff.get(row.id)?.gradeScopes.sort((a, b) => a - b) ?? [],
      eventTypeScopes: scopesByStaff.get(row.id)?.eventTypeScopes.sort() ?? [],
    }));
  });
}
