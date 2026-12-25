import "server-only";
import { createClient, isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";
import { z } from "zod";
import { getSchoolById } from "@/lib/db/schools";
import { getStaffUserByAuthId } from "@/lib/db/staff";
import { canEditEvents } from "@/lib/events/scope";
import { hasService } from "@/lib/services";
import type { AgentUser } from "./options";

/** Only tokens issued to an agent carry `client_id`; the site's own login tokens do not. */
const AgentClaimsSchema = z.object({ client_id: z.string().min(1), exp: z.number() });

function readClaims(token: string) {
  try {
    const payload: unknown = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    return AgentClaimsSchema.safeParse(payload).data ?? null;
  } catch {
    return null;
  }
}

/** Supabase could not check the token, which says nothing about whether it is valid. */
function isOutage(error: AuthError): boolean {
  return isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500;
}

/** Whether an agent may prepare events for this staff member. */
export async function toAgentUser(staff: Awaited<ReturnType<typeof getStaffUserByAuthId>>): Promise<AgentUser | null> {
  if (!staff?.schoolId || staff.demoExpiresAt || staff.isPlatformSupport || !canEditEvents(staff)) return null;
  const school = await getSchoolById(staff.schoolId);
  return school && hasService(school, "gantt") ? { ...staff, schoolId: staff.schoolId } : null;
}

/**
 * The teacher behind an agent's access token, or null. Supabase checks the token first, so a
 * disconnected agent or a banned teacher fails there; the claims are only read after that.
 * Throws when the check itself failed, so an outage is not reported as a lost connection.
 */
export async function verifyAgentToken(
  token: string,
): Promise<{ user: AgentUser; clientId: string; expiresAt: number } | null> {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error && isOutage(error)) throw error;
  if (error || !data.user) return null;
  const claims = readClaims(token);
  if (!claims) return null;
  const user = await toAgentUser(await getStaffUserByAuthId(data.user.id));
  return user && { user, clientId: claims.client_id, expiresAt: claims.exp };
}
