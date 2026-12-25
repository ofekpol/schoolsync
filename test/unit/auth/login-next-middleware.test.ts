// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import { middleware } from "@/middleware";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => vi.unstubAllEnvs());

it("keeps the query string of the page a signed-out visitor asked for", async () => {
  const res = await middleware(new NextRequest("http://localhost/events/new?resumeId=abc"));
  const location = new URL(res.headers.get("location")!);
  expect(location.pathname).toBe("/auth/login");
  expect(location.searchParams.get("next")).toBe("/events/new?resumeId=abc");
});
