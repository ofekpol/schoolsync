// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const getStaffUserByAuthId = vi.fn();
const getSchoolById = vi.fn();
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/db/staff", () => ({ getStaffUserByAuthId: (id: string) => getStaffUserByAuthId(id) }));
vi.mock("@/lib/db/schools", () => ({ getSchoolById: (id: string) => getSchoolById(id) }));

import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { verifyAgentToken } from "@/lib/mcp/auth";

const EXP = 1_900_000_000;
const token = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const agentToken = token({ client_id: "claude", exp: EXP });
const teacher = {
  id: "u1", schoolId: "s1", role: "editor", status: "active", email: "t@test", fullName: "T",
  mustChangePassword: false, demoExpiresAt: null,
};

beforeEach(() => {
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  getStaffUserByAuthId.mockReset().mockResolvedValue(teacher);
  getSchoolById.mockReset().mockResolvedValue({ id: "s1", services: ["gantt"] });
});

describe("verifyAgentToken", () => {
  it("returns the teacher behind an agent's token", async () => {
    expect(await verifyAgentToken(agentToken)).toEqual({ user: teacher, clientId: "claude", expiresAt: EXP });
    expect(getUser).toHaveBeenCalledWith(agentToken);
    expect(getStaffUserByAuthId).toHaveBeenCalledWith("u1");
  });

  it("refuses a token Supabase rejects, without reading its claims", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "session missing" } });
    expect(await verifyAgentToken(agentToken)).toBeNull();
    expect(getStaffUserByAuthId).not.toHaveBeenCalled();
  });

  it.each([
    ["unreachable", new AuthRetryableFetchError("fetch failed", 0)],
    ["failing", { message: "internal", status: 500 }],
    ["rate limiting us", { message: "slow down", status: 429 }],
  ])("throws instead of refusing while Supabase is %s", async (_name, error) => {
    getUser.mockResolvedValue({ data: { user: null }, error });
    await expect(verifyAgentToken(agentToken)).rejects.toThrow();
  });

  it("refuses the site's own login token", async () => {
    expect(await verifyAgentToken(token({ exp: EXP }))).toBeNull();
  });

  it.each([
    ["no staff row", null],
    ["a viewer", { ...teacher, role: "viewer" }],
    ["a deactivated teacher", { ...teacher, status: "deactivated" }],
    ["a teacher who must change password", { ...teacher, mustChangePassword: true }],
    ["a demo user", { ...teacher, demoExpiresAt: new Date() }],
    ["a platform admin's support row", { ...teacher, isPlatformSupport: true }],
    ["a user without a school", { ...teacher, schoolId: null }],
  ])("refuses %s", async (_name, row) => {
    getStaffUserByAuthId.mockResolvedValue(row);
    expect(await verifyAgentToken(agentToken)).toBeNull();
  });

  it("refuses a school without the calendar service", async () => {
    getSchoolById.mockResolvedValue({ id: "s1", services: ["rooms"] });
    expect(await verifyAgentToken(agentToken)).toBeNull();
  });
});
