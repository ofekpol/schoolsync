// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ACT_COOKIE, ACT_HEADER, actSecret, signActSession } from "@/lib/auth/act-session";

// A signed-in Supabase user, so requests that pass the acting check reach next().
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));

import { middleware } from "@/middleware";

const SID = "33333333-3333-4333-8333-333333333333";

async function actCookie(expOffsetMs: number): Promise<string> {
  return signActSession(
    {
      sid: SID,
      authUserId: "44444444-4444-4444-8444-444444444444",
      schoolId: "22222222-2222-4222-8222-222222222222",
      staffId: "11111111-1111-4111-8111-111111111111",
      exp: Date.now() + expOffsetMs,
    },
    (await actSecret())!,
  );
}

function request(path: string, opts: { cookie?: string; header?: string; method?: string } = {}): NextRequest {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = `${ACT_COOKIE}=${opts.cookie}`;
  if (opts.header) headers[ACT_HEADER] = opts.header;
  return new NextRequest(`http://localhost${path}`, { method: opts.method ?? "GET", headers });
}

const passedThrough = (res: Response): boolean => res.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  vi.stubEnv("DEMO_SESSION_SECRET", "s".repeat(32));
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => vi.unstubAllEnvs());

describe("middleware: acting context", () => {
  it("lets a write through when its header matches the acting session", async () => {
    const cookie = await actCookie(60_000);
    expect(passedThrough(await middleware(request("/api/v1/events", { cookie, header: SID, method: "POST" })))).toBe(true);
  });

  it("rejects a write rendered outside this acting session (missing or other header)", async () => {
    const cookie = await actCookie(60_000);
    expect((await middleware(request("/api/v1/events", { cookie, method: "POST" }))).status).toBe(409);
    const other = "55555555-5555-4555-8555-555555555555";
    expect((await middleware(request("/api/v1/admin/staff", { cookie, header: other, method: "POST" }))).status).toBe(409);
  });

  it("rejects a write from a tab rendered while acting after the user exited", async () => {
    expect((await middleware(request("/api/v1/events", { header: SID, method: "PATCH" }))).status).toBe(409);
  });

  it("rejects a write with an expired acting cookie and clears it", async () => {
    const res = await middleware(request("/api/v1/events", { cookie: await actCookie(-1000), header: SID, method: "POST" }));
    expect(res.status).toBe(409);
    expect(res.headers.get("set-cookie")).toContain(`${ACT_COOKIE}=;`);
  });

  it("sends a page with an expired acting cookie back to /platform/schools", async () => {
    const res = await middleware(request("/dashboard", { cookie: await actCookie(-1000) }));
    expect(res.headers.get("location")).toBe("http://localhost/platform/schools");
  });

  it("does not require the header on reads, platform routes or logout", async () => {
    const cookie = await actCookie(60_000);
    expect(passedThrough(await middleware(request("/api/v1/events", { cookie })))).toBe(true);
    expect(passedThrough(await middleware(request("/api/v1/platform/schools/x", { cookie, method: "PATCH" })))).toBe(true);
    expect(passedThrough(await middleware(request("/api/v1/auth/logout", { cookie, method: "POST" })))).toBe(true);
  });

  it("sends the login page through the audited exit route", async () => {
    const res = await middleware(request("/auth/login?next=%2Fdashboard", { cookie: await actCookie(60_000) }));
    expect(res.headers.get("location")).toBe("http://localhost/auth/exit-acting?next=%2Fdashboard");
    expect(passedThrough(await middleware(request("/auth/exit-acting", { cookie: await actCookie(60_000) })))).toBe(true);
  });

  it("checks writes on public paths that still act as staff", async () => {
    const res = await middleware(request("/api/v1/ical-subscriptions/personal", { header: SID, method: "POST" }));
    expect(res.status).toBe(409);
  });

  it("leaves public pages alone when the acting cookie expired", async () => {
    const res = await middleware(request("/schedule", { cookie: await actCookie(-1000) }));
    expect(passedThrough(res)).toBe(true);
  });
});
