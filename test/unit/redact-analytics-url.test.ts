import { describe, expect, it } from "vitest";
import { redactAnalyticsUrl } from "@/lib/redact-analytics-url";

const ORIGIN = "https://schoolsync.example";
const SCHOOL_TOKEN = "ab12".repeat(16);
const INVITE_TOKEN = "11111111-2222-4333-8444-555555555555";

describe("redactAnalyticsUrl", () => {
  it.each([
    ["invite token in the path", `/invite/${INVITE_TOKEN}?error=expired`, "/invite"],
    ["invite token in the query", `/auth/register?token=${INVITE_TOKEN}`, "/auth/register"],
    ["school token as the first segment", `/${SCHOOL_TOKEN}`, "/[school]"],
    ["school token before a view", `/${SCHOOL_TOKEN}/agenda`, "/[school]/agenda"],
    ["school token in the query", `/schedule?school=${SCHOOL_TOKEN}`, "/schedule"],
    ["session tokens in the hash", "/auth/confirm#access_token=secret", "/auth/confirm"],
  ])("removes the %s", (_name, input, expected) => {
    expect(redactAnalyticsUrl(ORIGIN + input)).toBe(ORIGIN + expected);
  });

  it("keeps ordinary paths and campaign parameters", () => {
    expect(redactAnalyticsUrl(`${ORIGIN}/dashboard`)).toBe(`${ORIGIN}/dashboard`);
    expect(redactAnalyticsUrl(`${ORIGIN}/demo?utm_source=facebook&school=${SCHOOL_TOKEN}`)).toBe(
      `${ORIGIN}/demo?utm_source=facebook`,
    );
  });
});
