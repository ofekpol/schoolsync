import "server-only";
import { cookies } from "next/headers";
import { ACT_COOKIE, actSecret, verifyActSession } from "@/lib/auth/act-session";
import { auditSupportAccess } from "@/lib/db/platform-support";
import { getSession } from "@/lib/auth/session";

/**
 * Ends a platform admin's acting session, whichever way they leave (Exit, logout,
 * sign-in, the login page). The exit is audited only when the signed-in user is the one
 * who entered; anyone else (a copied cookie) just has it cleared.
 */
export async function endActingSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACT_COOKIE)?.value;
  if (!token) return;
  const session = await verifyActSession(token, await actSecret());
  const authUser = session ? await getSession() : null;
  if (session && authUser?.id === session.authUserId) {
    await auditSupportAccess(session, "platform_support_exit");
  }
  cookieStore.delete(ACT_COOKIE);
}
