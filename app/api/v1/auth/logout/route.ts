import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearDemoCookie } from "@/lib/auth/demo-guard";
import { endActingSession } from "@/lib/auth/end-acting";

export async function POST(): Promise<NextResponse> {
  await clearDemoCookie();
  await endActingSession();
  // Demo sessions have no Supabase session; skip when Supabase isn't configured (CI).
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createSupabaseServerClient();
    // The default scope signs out everywhere, which also disconnects the teacher's AI agent.
    await supabase.auth.signOut({ scope: "local" });
  }
  return NextResponse.json({ ok: true }, { status: 200 });
}
