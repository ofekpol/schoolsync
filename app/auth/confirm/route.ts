import { type NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearDemoCookie } from "@/lib/auth/demo-guard";
import { createStaffUserFromInvite, getStaffUserByAuthId } from "@/lib/db/staff";
import { createPendingRegistration, getPendingRegistrationByAuthId } from "@/lib/db/pending";
import { resolveSchoolIdFromParam } from "@/lib/db/schools";
import { getInviteByToken, markInviteUsed, updateInviteUsedBy } from "@/lib/db/invites";

/** Turns a confirmed sign-up into a staff user (invite) or a pending registration; returns where to go next. */
async function registerConfirmedUser(authUser: User): Promise<string> {
  const email = authUser.email ?? "";
  const fullName = String(authUser.user_metadata?.full_name ?? email).trim() || email;
  const inviteToken = authUser.user_metadata?.invite_token as string | undefined;

  if (inviteToken) {
    try {
      const invite = await getInviteByToken(inviteToken);
      const isValid =
        invite &&
        !invite.revokedAt &&
        (invite.multiUse || !invite.usedAt);

      if (isValid) {
        // For single-use invites, atomically claim the slot before creating the staff user
        // to prevent duplicate redemptions from concurrent requests.
        if (!invite.multiUse) {
          const { affected } = await markInviteUsed(inviteToken, null, false);
          if (affected === 0) {
            return `/invite/${inviteToken}?error=expired`;
          }
        }

        const staffUser = await createStaffUserFromInvite({
          authUserId: authUser.id,
          schoolId: invite.schoolId,
          email,
          fullName,
          role: invite.role,
          gradeScopes: invite.gradeScopes,
          eventTypeScopes: invite.eventTypeScopes,
        });

        if (!invite.multiUse) {
          await updateInviteUsedBy(inviteToken, staffUser.id);
        }

        return "/dashboard";
      }
    } catch {
      // Invite processing failed (e.g. schema mismatch during migration) —
      // fall through to create a pending registration so the user isn't stranded.
    }
  }

  // No (valid) invite: queue for the school whose sign-up link was used.
  if (!(await getPendingRegistrationByAuthId(authUser.id))) {
    await createPendingRegistration({
      authUserId: authUser.id,
      email,
      fullName,
      schoolId: await resolveSchoolIdFromParam(authUser.user_metadata?.school),
    });
  }
  return "/auth/login?confirmed=1";
}

/**
 * Password reset. Verifying the hash here, unlike the callback's PKCE code, works when the
 * email is opened in a different browser than the one that asked for the reset.
 */
async function confirmRecovery(tokenHash: string, origin: string): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "recovery",
  });

  // Deactivating a user bans the auth account, so Supabase refuses the link itself.
  if (error?.code === "user_banned") {
    return NextResponse.redirect(new URL("/auth/deactivated", origin));
  }
  if (error || !data.user) {
    return NextResponse.redirect(new URL("/auth/login?error=invalid_reset_link", origin));
  }

  const staffUser = await getStaffUserByAuthId(data.user.id);
  if (staffUser?.status === "deactivated") {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/auth/deactivated", origin));
  }
  if (!staffUser) {
    // The reset also confirms the email, so an unfinished sign-up never reaches the branch below.
    const nextPath = await registerConfirmedUser(data.user);
    if (nextPath.startsWith("/invite/")) return NextResponse.redirect(new URL(nextPath, origin));
  }
  return NextResponse.redirect(new URL("/auth/change-password", origin));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  await clearDemoCookie();
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  if (tokenHash && type === "recovery") {
    return confirmRecovery(tokenHash, origin);
  }

  if (!tokenHash || type !== "signup") {
    return NextResponse.redirect(new URL("/auth/login?error=invalid_token", origin));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "signup",
  });

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/auth/login?error=invalid_token", origin));
  }

  const authUser = data.user;
  const existing = await getStaffUserByAuthId(authUser.id);
  if (existing) {
    return NextResponse.redirect(new URL("/auth/login?confirmed=1", origin));
  }

  return NextResponse.redirect(new URL(await registerConfirmedUser(authUser), origin));
}
