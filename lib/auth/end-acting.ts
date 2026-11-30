import "server-only";
import { cookies } from "next/headers";
import { ACT_COOKIE, actSecret, verifyActSession } from "@/lib/auth/act-session";
import { auditSupportAccess } from "@/lib/db/platform-support";

/**
 * Ends a platform admin's acting session, whichever way they leave (Exit, logout,
 * sign-in, the login page): audits the exit of a verified session, then clears the cookie.
 */
export async function endActingSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACT_COOKIE)?.value;
  if (!token) return;
  const session = await verifyActSession(token, await actSecret());
  if (session) {
    await auditSupportAccess(session.schoolId, session.staffId, "platform_support_exit", session.authUserId);
  }
  cookieStore.delete(ACT_COOKIE);
}
