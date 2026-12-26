import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";

// Mock @/lib/supabase/server so getSession() is testable in isolation
const getUserMock = vi.fn();
const getClaimsMock = vi.fn(async (): Promise<unknown> => ({ data: { claims: { sub: "u1" } }, error: null }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: getUserMock, getClaims: getClaimsMock },
  }),
}));

// Mock the new lib/db/staff module — keeps the unit test free of DB
const getStaffUserByAuthIdMock = vi.fn();
vi.mock("@/lib/db/staff", () => ({
  getStaffUserByAuthId: (...args: unknown[]) => getStaffUserByAuthIdMock(...args),
}));

const isPlatformAdminMock = vi.fn();
vi.mock("@/lib/db/platform-admins", () => ({
  isPlatformAdmin: (...args: unknown[]) => isPlatformAdminMock(...args),
}));
const getSupportStaffUserMock = vi.fn();
vi.mock("@/lib/db/platform-support", () => ({
  getSupportStaffUser: (...args: unknown[]) => getSupportStaffUserMock(...args),
}));

import { getSession, getStaffUser } from "@/lib/auth/session";
import { ACT_COOKIE, actSecret, signActSession } from "@/lib/auth/act-session";

// Route handlers read the demo / acting cookies; there is no request scope in unit tests.
const cookieValues = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined),
    delete: () => undefined,
  }),
}));

describe("AUTH-04: getSession()", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    getStaffUserByAuthIdMock.mockReset();
  });

  it("returns null when no auth cookie present", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });
    await expect(getSession()).resolves.toBeNull();
  });

  it("returns User object when valid session exists", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "u1", email: "x@y" } }, error: null });
    const u = await getSession();
    expect(u?.id).toBe("u1");
  });

  it.each([
    ["a token issued to an AI agent", { data: { claims: { sub: "u1", client_id: "claude" } }, error: null }],
    ["claims that cannot be read", { data: null, error: { message: "bad" } }],
  ])("returns null for %s", async (_name, claims) => {
    getUserMock.mockResolvedValue({ data: { user: { id: "u1", email: "x@y" } }, error: null });
    getClaimsMock.mockResolvedValueOnce(claims);
    await expect(getSession()).resolves.toBeNull();
  });

  it("returns null when getUser errors (invalid JWT)", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: { message: "bad jwt" } });
    await expect(getSession()).resolves.toBeNull();
  });

  it("uses getUser() not getSession() (security: Pitfall 2)", () => {
    // Static check: source contains 'getUser(' and does NOT call .auth.getSession()
    const src = require("node:fs").readFileSync(
      require("node:path").join(__dirname, "../../../lib/auth/session.ts"),
      "utf8",
    );
    expect(src).toMatch(/auth\.getUser\(/);
    expect(src).not.toMatch(/auth\.getSession\(/);
  });

  it("does NOT import supabaseAdmin (CLAUDE.md: service-role stays in lib/db/)", () => {
    const src = require("node:fs").readFileSync(
      require("node:path").join(__dirname, "../../../lib/auth/session.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/supabaseAdmin/);
  });
});

describe("AUTH-04: getStaffUser()", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    getStaffUserByAuthIdMock.mockReset();
  });

  it("returns null when no auth user", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });
    await expect(getStaffUser()).resolves.toBeNull();
    expect(getStaffUserByAuthIdMock).not.toHaveBeenCalled();
  });

  it("returns null when auth user has no matching staff_users row", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "u1", email: "x@y" } }, error: null });
    getStaffUserByAuthIdMock.mockResolvedValue(null);
    await expect(getStaffUser()).resolves.toBeNull();
  });

  it("never binds a session to a staff row by email", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "attacker", email: "admin@school.test" } }, error: null });
    getStaffUserByAuthIdMock.mockResolvedValue(null);
    await expect(getStaffUser()).resolves.toBeNull();
    expect(getStaffUserByAuthIdMock).toHaveBeenCalledTimes(1);
    expect(getStaffUserByAuthIdMock).toHaveBeenCalledWith("attacker");
  });

  it("returns staff record when row exists", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "u1", email: "x@y" } }, error: null });
    getStaffUserByAuthIdMock.mockResolvedValue({
      id: "u1",
      schoolId: "s1",
      role: "admin",
      email: "x@y",
      fullName: "X Y",
    });
    const s = await getStaffUser();
    expect(s?.schoolId).toBe("s1");
    expect(getStaffUserByAuthIdMock).toHaveBeenCalledWith("u1");
  });
});

describe("getStaffUser() while acting as a school's support admin", () => {
  const AUTH_ID = "44444444-4444-4444-8444-444444444444";
  const SUPPORT = { id: "11111111-1111-4111-8111-111111111111", schoolId: "22222222-2222-4222-8222-222222222222" };

  beforeEach(async () => {
    vi.stubEnv("DEMO_SESSION_SECRET", "s".repeat(32));
    getUserMock.mockReset();
    getStaffUserByAuthIdMock.mockReset();
    isPlatformAdminMock.mockReset();
    getSupportStaffUserMock.mockReset();
    const token = await signActSession(
      {
        sid: "33333333-3333-4333-8333-333333333333",
        authUserId: AUTH_ID,
        schoolId: SUPPORT.schoolId,
        staffId: SUPPORT.id,
        exp: Date.now() + 60_000,
      },
      (await actSecret())!,
    );
    cookieValues.set(ACT_COOKIE, token);
    // The user's own staff row in their home school: must never be returned while acting.
    getStaffUserByAuthIdMock.mockResolvedValue({ id: AUTH_ID, schoolId: "home" });
    getSupportStaffUserMock.mockResolvedValue({ ...SUPPORT, role: "admin", isPlatformSupport: true });
  });
  afterEach(() => {
    cookieValues.clear();
    vi.unstubAllEnvs();
  });

  it("returns the support row with the acting session id for a platform admin", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: AUTH_ID } }, error: null });
    isPlatformAdminMock.mockResolvedValue(true);
    const user = await getStaffUser();
    expect(user).toMatchObject({ id: SUPPORT.id, actingSessionId: "33333333-3333-4333-8333-333333333333" });
    expect(getSupportStaffUserMock).toHaveBeenCalledWith(SUPPORT.id, SUPPORT.schoolId);
  });

  it.each([
    ["removed from platform_admins", AUTH_ID, false],
    ["signed in as another user", "55555555-5555-4555-8555-555555555555", true],
  ])("returns null, not the home-school row, when %s", async (_label, authId, platform) => {
    getUserMock.mockResolvedValue({ data: { user: { id: authId } }, error: null });
    isPlatformAdminMock.mockResolvedValue(platform);
    await expect(getStaffUser()).resolves.toBeNull();
    expect(getStaffUserByAuthIdMock).not.toHaveBeenCalled();
  });

  it("returns null when the support row is no longer valid", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: AUTH_ID } }, error: null });
    isPlatformAdminMock.mockResolvedValue(true);
    getSupportStaffUserMock.mockResolvedValue(null);
    await expect(getStaffUser()).resolves.toBeNull();
    expect(getStaffUserByAuthIdMock).not.toHaveBeenCalled();
  });
});
