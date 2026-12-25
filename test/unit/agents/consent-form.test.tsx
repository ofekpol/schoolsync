import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "@/messages/he.json";

const oauth = { getAuthorizationDetails: vi.fn(), approveAuthorization: vi.fn(), denyAuthorization: vi.fn() };
const leaveTo = vi.fn();
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => ({ auth: { oauth } }) }));
vi.mock("@/components/agents/redirect-target", async (original) => ({
  ...(await original<typeof import("@/components/agents/redirect-target")>()),
  leaveTo: (url: string) => leaveTo(url),
}));

import { ConsentForm } from "@/components/agents/ConsentForm";
import { isWebOrAppUrl, redirectHost } from "@/components/agents/redirect-target";

const DETAILS = {
  authorization_id: "auth-1",
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  client: { id: "c1", name: "Claude", uri: "", logo_uri: "" },
  user: { id: "u1", email: "teacher@school.test" },
  scope: "openid",
};
const BACK = "https://claude.ai/api/mcp/auth_callback?code=1";

function show(authorizationId = "auth-1") {
  render(
    <NextIntlClientProvider locale="he" messages={{ common: messages.common, agents: messages.agents }}>
      <ConsentForm authorizationId={authorizationId} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);
beforeEach(() => {
  leaveTo.mockReset();
  oauth.getAuthorizationDetails.mockReset().mockResolvedValue({ data: DETAILS, error: null });
  oauth.approveAuthorization.mockReset().mockResolvedValue({ data: { redirect_url: BACK }, error: null });
  oauth.denyAuthorization.mockReset().mockResolvedValue({ data: { redirect_url: `${BACK}&error=denied` }, error: null });
});

describe("ConsentForm", () => {
  it("shows who asks, where the access goes and which account is used", async () => {
    show();
    expect(await screen.findByRole("heading", { name: /Claude/ })).toBeInTheDocument();
    expect(screen.getByText("claude.ai")).toBeInTheDocument();
    expect(screen.getByText("teacher@school.test")).toBeInTheDocument();
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it.each([
    ["חיבור", "approveAuthorization", BACK],
    ["ביטול", "denyAuthorization", `${BACK}&error=denied`],
  ] as const)("%s sends one answer and returns to the agent", async (label, method, target) => {
    show();
    await userEvent.dblClick(await screen.findByRole("button", { name: label }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(target));
    expect(oauth[method]).toHaveBeenCalledTimes(1);
    expect(oauth[method]).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true });
  });

  it("tells the teacher to return when the agent is an app and this page stays open", async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: "cursor://oauth/cb?code=1" }, error: null });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "חיבור" }));
    expect(await screen.findByRole("status")).toHaveTextContent(messages.agents.consent.done);
    expect(screen.queryByRole("button", { name: "חיבור" })).toBeNull();
  });

  it("goes straight back when the agent was already approved", async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: BACK }, error: null });
    show();
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith(BACK));
    expect(screen.queryByRole("button", { name: "חיבור" })).toBeNull();
  });

  it("explains an expired request and offers nothing to approve", async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: "expired" } });
    show();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "חיבור" })).toBeNull();
  });

  it("lets the teacher try again when approving fails", async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: null, error: { message: "network" } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "חיבור" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "חיבור" })).toBeEnabled();
    expect(leaveTo).not.toHaveBeenCalled();
  });
});

describe("redirect target", () => {
  it("names the host, or the whole address when there is none", () => {
    expect(redirectHost("https://claude.ai/cb")).toBe("claude.ai");
    expect(redirectHost("http://localhost:6274/cb")).toBe("localhost:6274");
    expect(redirectHost("myagent:callback")).toBe("myagent:callback");
  });

  it("never runs a script an agent registered as its address", () => {
    expect(isWebOrAppUrl("https://claude.ai/cb")).toBe(true);
    expect(isWebOrAppUrl("cursor://oauth/cb")).toBe(true);
    for (const url of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "vbscript:x", "blob:x", "nonsense"]) {
      expect(isWebOrAppUrl(url)).toBe(false);
    }
  });
});
