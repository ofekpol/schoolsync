import { cookies } from "next/headers";
import { ACT_COOKIE } from "@/lib/auth/act-session";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSession, getStaffUser } from "@/lib/auth/session";
import { demoDisabledResponse, isDemoUser, isSupportUser, supportDisabledResponse } from "@/lib/auth/demo-guard";
import { db } from "@/lib/db/client";
import { staffUsers } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const ChangePasswordSchema = z.object({
  password: z
    .string()
    .min(8, "סיסמה חייבת להכיל לפחות 8 תווים")
    .regex(/[A-Z]/, "סיסמה חייבת להכיל לפחות אות גדולה אחת")
    .regex(/[0-9]/, "סיסמה חייבת להכיל לפחות ספרה אחת"),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const current = await getStaffUser();
  if (isDemoUser(current)) return demoDisabledResponse();
  // Any acting cookie, valid or not: a failed acting check must not fall through to the real account.
  if (isSupportUser(current) || (await cookies()).has(ACT_COOKIE)) return supportDisabledResponse();
  const authUser = await getSession();
  if (!authUser) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = ChangePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation_error", details: parsed.error.flatten() },
      { status: 422 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await db
    .update(staffUsers)
    .set({ mustChangePassword: false })
    .where(eq(staffUsers.id, authUser.id));

  return NextResponse.json({ ok: true });
}
