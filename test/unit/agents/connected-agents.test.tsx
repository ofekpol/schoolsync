import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "@/messages/he.json";

const oauth = { listGrants: vi.fn(), revokeGrant: vi.fn() };
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => ({ auth: { oauth } }) }));

import { ConnectedAgents } from "@/components/agents/ConnectedAgents";

const grant = (id: string, name: string) => ({
  client: { id, name, uri: "", logo_uri: "" }, scopes: [], granted_at: "2026-12-25T12:00:00Z",
});

function show() {
  render(
    <NextIntlClientProvider locale="he" messages={{ common: messages.common, agents: messages.agents }}>
      <ConnectedAgents />
    </NextIntlClientProvider>,
  );
}

/** jsdom always reports the page as visible, so the event alone is a return to it. */
const returnToPage = () => fireEvent(document, new Event("visibilitychange"));

afterEach(cleanup);
beforeEach(() => {
  oauth.listGrants.mockReset().mockResolvedValue({ data: [grant("c1", "Claude"), grant("c2", "Muse")], error: null });
  oauth.revokeGrant.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("ConnectedAgents", () => {
  it("lists each agent with the day and Israel time it was connected", async () => {
    show();
    expect(await screen.findByText("Claude")).toBeInTheDocument();
    expect(screen.getAllByText(/25 בדצמבר.*14:00/)).toHaveLength(2);
  });

  it("shows an agent approved in another tab when the teacher returns to the page", async () => {
    oauth.listGrants.mockResolvedValueOnce({ data: [], error: null });
    show();
    expect(await screen.findByText(messages.agents.none)).toBeInTheDocument();
    returnToPage();
    expect(await screen.findByText("Muse")).toBeInTheDocument();
  });

  it("clears a failed load once a later one succeeds", async () => {
    oauth.listGrants.mockResolvedValueOnce({ data: null, error: { message: "network" } });
    show();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    returnToPage();
    expect(await screen.findByText("Muse")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not bring back a disconnected agent when an older refresh answers late", async () => {
    show();
    await screen.findByText("Claude");
    let answerLate: (value: unknown) => void = () => {};
    oauth.listGrants.mockReturnValueOnce(new Promise((resolve) => { answerLate = resolve; }));
    returnToPage();
    await userEvent.click(screen.getByRole("button", { name: "ניתוק Claude" }));
    await waitFor(() => expect(screen.queryByText("Claude")).toBeNull());
    await act(async () => answerLate({ data: [grant("c1", "Claude"), grant("c2", "Muse")], error: null }));
    expect(screen.queryByText("Claude")).toBeNull();
  });

  it("disconnects only the chosen agent", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "ניתוק Claude" }));
    await waitFor(() => expect(screen.queryByText("Claude")).toBeNull());
    expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: "c1" });
    expect(screen.getByText("Muse")).toBeInTheDocument();
  });

  it("keeps the agent listed when disconnecting fails", async () => {
    oauth.revokeGrant.mockResolvedValue({ data: null, error: { message: "network" } });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "ניתוק Claude" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Claude")).toBeInTheDocument();
  });

  it("says so when the list cannot be loaded, instead of showing no agents", async () => {
    oauth.listGrants.mockResolvedValue({ data: null, error: { message: "network" } });
    show();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(messages.agents.none)).toBeNull();
  });
});
