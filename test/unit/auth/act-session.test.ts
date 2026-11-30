// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actSecret, signActSession, verifyActSession } from "@/lib/auth/act-session";
import { demoSecret, signDemoSession, verifyDemoSession } from "@/lib/auth/demo-session";

const SECRET = "s".repeat(32);
const SESSION = {
  sid: "33333333-3333-4333-8333-333333333333",
  authUserId: "44444444-4444-4444-8444-444444444444",
  schoolId: "22222222-2222-4222-8222-222222222222",
  staffId: "11111111-1111-4111-8111-111111111111",
};

beforeEach(() => vi.stubEnv("DEMO_SESSION_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

describe("act session token", () => {
  it("round-trips a valid session", async () => {
    const secret = await actSecret();
    const token = await signActSession({ ...SESSION, exp: Date.now() + 60_000 }, secret!);
    expect(await verifyActSession(token, secret)).toMatchObject(SESSION);
  });

  it("rejects expired, tampered and secretless tokens", async () => {
    const secret = await actSecret();
    const expired = await signActSession({ ...SESSION, exp: Date.now() - 1 }, secret!);
    const valid = await signActSession({ ...SESSION, exp: Date.now() + 60_000 }, secret!);
    expect(await verifyActSession(expired, secret)).toBeNull();
    expect(await verifyActSession(`${valid.slice(0, -3)}xyz`, secret)).toBeNull();
    expect(await verifyActSession(valid, null)).toBeNull();
  });

  it("is null when the demo secret is unset", async () => {
    vi.stubEnv("DEMO_SESSION_SECRET", "");
    expect(await actSecret()).toBeNull();
  });

  it("does not accept a demo token, and a demo check does not accept an acting token", async () => {
    const exp = Date.now() + 60_000;
    const demoToken = await signDemoSession({ staffId: SESSION.staffId, schoolId: SESSION.schoolId, exp }, demoSecret()!);
    const actToken = await signActSession({ ...SESSION, exp }, (await actSecret())!);
    expect(await verifyActSession(demoToken, await actSecret())).toBeNull();
    expect((await verifyDemoSession(actToken, demoSecret())).status).toBe("invalid");
  });
});
