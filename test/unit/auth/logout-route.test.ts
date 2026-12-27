import { beforeEach, expect, it, vi } from "vitest";

const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { signOut } }),
}));
vi.mock("@/lib/auth/demo-guard", () => ({ clearDemoCookie: vi.fn() }));
vi.mock("@/lib/auth/end-acting", () => ({ endActingSession: vi.fn() }));

import { POST } from "@/app/api/v1/auth/logout/route";

beforeEach(() => {
  signOut.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  return () => vi.unstubAllEnvs();
});

// Supabase signs the user out everywhere by default, which also disconnects their AI agent.
it("signs out this browser only, so the teacher's AI agent stays connected", async () => {
  const response = await POST();

  expect(response.status).toBe(200);
  expect(signOut).toHaveBeenCalledWith({ scope: "local" });
});
