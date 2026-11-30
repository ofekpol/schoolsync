import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/platform-admin";
import { guardFailureResponse } from "@/lib/auth/thrown-response";
import { clearDemoCookie } from "@/lib/auth/demo-guard";
import {
  ACT_COOKIE,
  ACT_SESSION_MS,
  actCookieOptions,
  actSecret,
  signActSession,
  verifyActSession,
} from "@/lib/auth/act-session";
import { auditSupportAccess, ensureSupportStaff } from "@/lib/db/platform-support";
import { endActingSession } from "@/lib/auth/end-acting";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST — a platform admin enters the school as its "EduSolutions support" admin
 * (docs/superpowers/plans/2026-11-30-platform-admin-enter-school.md).
 * DELETE — leaves it. Entering another school requires leaving first.
 */
export async function POST(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  let authUserId: string;
  try {
    authUserId = (await requirePlatformAdmin()).id;
  } catch (e) {
    return guardFailureResponse(e);
  }
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const secret = await actSecret();
  if (!secret) return NextResponse.json({ error: "unavailable" }, { status: 503 });

  const cookieStore = await cookies();
  if (await verifyActSession(cookieStore.get(ACT_COOKIE)?.value, secret)) {
    return NextResponse.json({ error: "already_acting" }, { status: 409 });
  }
  const staffId = await ensureSupportStaff(id.data);
  if (!staffId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const token = await signActSession(
    { sid: randomUUID(), authUserId, schoolId: id.data, staffId, exp: Date.now() + ACT_SESSION_MS },
    secret,
  );
  await auditSupportAccess(id.data, staffId, "platform_support_enter", authUserId);
  await clearDemoCookie();
  cookieStore.set(ACT_COOKIE, token, actCookieOptions());
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function DELETE(): Promise<NextResponse> {
  await endActingSession();
  return NextResponse.json({ ok: true }, { status: 200 });
}
