import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getStaffUserByAuthId, type StaffUserRecord } from "@/lib/db/staff";
import { getDemoStaffUser } from "@/lib/db/demo";
import { DEMO_COOKIE, demoSecret, verifyDemoSession } from "@/lib/auth/demo-session";
import { ACT_COOKIE, actSecret, verifyActSession } from "@/lib/auth/act-session";
import { isPlatformAdmin } from "@/lib/db/platform-admins";
import { getSupportStaffUser } from "@/lib/db/platform-support";

/**
 * Returns the authenticated Supabase auth user or null.
 * Uses getUser() (validates JWT against Supabase Auth server) — NEVER getSession()
 * which only reads the cookie locally (Pitfall 2 — research RESEARCH.md line 557).
 * A token issued to an AI agent carries `client_id` and is no site session: accepting it here
 * would let the agent publish through the ordinary routes. Unreadable claims are refused too.
 */
export async function getSession(): Promise<User | null> {
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, claims] = await Promise.all([supabase.auth.getUser(), supabase.auth.getClaims()]);
  if (error || !data?.user) return null;
  if (!claims.data || claims.data.claims.client_id) return null;
  return data.user;
}

export type { StaffUserRecord };

/**
 * Resolves the authenticated user's staff_users row. Returns null if no auth or no matching row.
 * Delegates the DB lookup to `lib/db/staff.ts` so this file does not import the service-role
 * client directly (CLAUDE.md: the service-role client must only be imported inside `lib/db/`).
 */
async function resolveStaffUser(): Promise<StaffUserRecord | null> {
  const cookieStore = await cookies();
  // A demo cookie is checked first and never touches Supabase (demo schools have no Auth users).
  const demoToken = cookieStore.get(DEMO_COOKIE)?.value;
  if (demoToken) {
    const check = await verifyDemoSession(demoToken, demoSecret());
    if (check.status !== "valid") return null;
    return getDemoStaffUser(check.session.staffId, check.session.schoolId);
  }
  const actToken = cookieStore.get(ACT_COOKIE)?.value;
  if (actToken) return resolveActingStaffUser(actToken);
  const authUser = await getSession();
  if (!authUser) return null;
  // Bind by auth id only: an email match would let any account with that email inherit the row.
  return getStaffUserByAuthId(authUser.id);
}

/**
 * A platform admin acting as a school's support row. Acting-only: any failed check is
 * null, never the user's own staff row, so a stale request cannot land in their home school.
 */
async function resolveActingStaffUser(token: string): Promise<StaffUserRecord | null> {
  const session = await verifyActSession(token, await actSecret());
  if (!session) return null;
  const authUser = await getSession();
  if (!authUser || authUser.id !== session.authUserId) return null;
  if (!(await isPlatformAdmin(authUser.id))) return null;
  const row = await getSupportStaffUser(session.staffId, session.schoolId);
  return row ? { ...row, actingSessionId: session.sid, actingAuthUserId: authUser.id } : null;
}

/**
 * Shares the validated auth and staff lookup across a single server render.
 * React clears this cache between requests, so no staff data crosses sessions.
 */
export const getStaffUser = cache(resolveStaffUser);
