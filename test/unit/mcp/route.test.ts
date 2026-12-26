// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const verifyAgentToken = vi.fn();
const prepareEvent = vi.fn();
const getEventOptions = vi.fn();
const reportServerError = vi.fn();
vi.mock("@/lib/mcp/auth", () => ({ verifyAgentToken: (token: string) => verifyAgentToken(token) }));
vi.mock("@/lib/mcp/prepare-event", () => ({ prepareEvent: (...args: unknown[]) => prepareEvent(...args) }));
vi.mock("@/lib/mcp/options", () => ({ getEventOptions: (user: unknown) => getEventOptions(user) }));
vi.mock("@/lib/support/error-report", () => ({ reportServerError: (...args: unknown[]) => reportServerError(...args) }));

import { POST } from "@/app/api/mcp/route";
import { GET as getMetadata } from "@/app/.well-known/oauth-protected-resource/[[...path]]/route";

const ORIGIN = "https://app.test";
const USER = { id: "u1", schoolId: "s1" };
const DRAFT_ID = "11111111-1111-4111-8111-111111111111";

async function rpc(method: string, params: object = {}, headers: Record<string, string> = { authorization: "Bearer t" }) {
  const response = await POST(
    new NextRequest(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? text;
  return { response, body: data ? JSON.parse(data) : null };
}
const callTool = (name: string, args: object = {}) => rpc("tools/call", { name, arguments: args });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", ORIGIN);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://supabase.test");
  verifyAgentToken.mockReset().mockResolvedValue({ user: USER, clientId: "claude", expiresAt: Math.floor(Date.now() / 1000) + 600 });
  prepareEvent.mockReset();
  getEventOptions.mockReset();
  reportServerError.mockReset();
});

describe("/api/mcp", () => {
  it("tells an agent without a token where to sign in", async () => {
    const { response } = await rpc("tools/list", {}, {});
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
    );
  });

  it("answers 401 once the teacher may no longer edit events", async () => {
    verifyAgentToken.mockResolvedValue(null);
    expect((await callTool("prepare_event")).response.status).toBe(401);
    expect(prepareEvent).not.toHaveBeenCalled();
  });

  it("offers exactly two tools, neither of which publishes", async () => {
    const { body } = await rpc("tools/list");
    const tools = body.result.tools as { name: string; annotations: Record<string, boolean> }[];
    expect(tools.map((tool) => tool.name)).toEqual(["get_event_options", "prepare_event"]);
    expect(tools[0].annotations.readOnlyHint).toBe(true);
    expect(tools[1].annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });

  // Each line answers something a real agent did wrong; see docs/runbooks/agent-scenarios.md.
  it("tells agents to leave publishing to the teacher, ask about an unclear type, and send repeating events to the site", async () => {
    const { body } = await rpc("tools/list");
    const { description } = body.result.tools[1] as { description: string };
    expect(description).toMatch(/never open reviewUrl yourself.*never.*sign-in details/i);
    expect(description).toMatch(/no event type clearly fits.*ask/i);
    expect(description).toMatch(/repeating events.*on the site/i);
  });

  it("returns the questions to ask when details are missing", async () => {
    const answer = { status: "needs_details", problems: [{ field: "title", reason: "missing", ask: "?" }], instruction: "Ask" };
    prepareEvent.mockResolvedValue(answer);
    const { body } = await callTool("prepare_event", {});
    expect(JSON.parse(body.result.content[0].text)).toEqual(answer);
    expect(body.result.isError).toBeFalsy();
    expect(prepareEvent).toHaveBeenCalledWith(USER, {}, ORIGIN, "claude");
  });

  it("passes the event through for the signed-in teacher", async () => {
    prepareEvent.mockResolvedValue({ status: "refused", reason: "not_a_draft" });
    const event = { draftId: DRAFT_ID, title: "טיול", grades: [8] };
    const { body } = await callTool("prepare_event", event);
    expect(prepareEvent).toHaveBeenCalledWith(USER, event, ORIGIN, "claude");
    expect(body.result.content[0].text).toContain("not_a_draft");
  });

  it("treats null and blank fields as not given, so the agent is asked about them", async () => {
    prepareEvent.mockResolvedValue({ status: "refused", reason: "not_a_draft" });
    await callTool("prepare_event", { draftId: "", title: "טיול", endDate: null, description: null, allDay: null, grades: null, endTime: " " });
    expect(prepareEvent).toHaveBeenCalledWith(USER, { title: "טיול" }, ORIGIN, "claude");
  });

  it("says the service is down, not that the teacher must reconnect, when the sign-in check breaks", async () => {
    verifyAgentToken.mockRejectedValue(new Error("connect ECONNREFUSED db.internal"));
    const { response, body } = await rpc("tools/list");
    expect(response.status).toBe(503);
    expect(response.headers.get("www-authenticate")).toBeNull();
    expect(JSON.stringify(body)).not.toContain("db.internal");
    expect(reportServerError).toHaveBeenCalledOnce();
  });

  it("refuses fields the tool does not have, such as a school", async () => {
    const { body } = await callTool("prepare_event", { title: "x", schoolId: "s2" });
    expect(body.error ?? body.result.isError).toBeTruthy();
    expect(prepareEvent).not.toHaveBeenCalled();
  });

  it("lists grades with their Hebrew names and no internal ids", async () => {
    getEventOptions.mockResolvedValue({
      today: "2026-12-25", grades: [8], eventTypes: [{ id: "secret-id", key: "trip", labelHe: "טיול", labelEn: "Trip" }],
    });
    const { body } = await callTool("get_event_options");
    const options = JSON.parse(body.result.content[0].text);
    expect(options).toMatchObject({
      today: "2026-12-25", weekday: "Friday", grades: [{ grade: 8, label: "ח" }], eventTypes: [{ key: "trip", labelHe: "טיול" }],
    });
    expect(JSON.stringify(body)).not.toContain("secret-id");
  });

  it("reports an unexpected error to us, not to the agent", async () => {
    prepareEvent.mockRejectedValue(new Error("connect ECONNREFUSED db.internal"));
    const { body } = await callTool("prepare_event", {});
    expect(body.result).toMatchObject({ isError: true, content: [{ text: "Something went wrong. Nothing was published." }] });
    expect(JSON.stringify(body)).not.toContain("db.internal");
    expect(reportServerError).toHaveBeenCalledOnce();
  });
});

it("publishes where agents sign in", async () => {
  const response = await getMetadata(new NextRequest(`${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`));
  expect(await response.json()).toMatchObject({
    resource: `${ORIGIN}/api/mcp`,
    authorization_servers: ["https://supabase.test/auth/v1"],
  });
});
