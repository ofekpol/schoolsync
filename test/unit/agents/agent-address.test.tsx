import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { AgentAddress } from "@/components/agents/AgentAddress";
import messages from "@/messages/he.json";

const URL = "https://app.test/api/mcp";

function show(writeText: () => Promise<void>) {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
  render(
    <NextIntlClientProvider locale="he" messages={{ agents: messages.agents }}>
      <AgentAddress url={URL} />
    </NextIntlClientProvider>,
  );
  return user;
}

afterEach(cleanup);

it("announces that the address was copied", async () => {
  const user = show(async () => undefined);
  await user.click(screen.getByRole("button"));
  expect(await screen.findByText(messages.agents.copied, { selector: "[role=status]" })).toBeInTheDocument();
});

it("selects the address and says so when the browser blocks copying", async () => {
  const user = show(async () => Promise.reject(new Error("denied")));
  await user.click(screen.getByRole("button"));
  expect(await screen.findByText(messages.agents.copyFailed)).toBeInTheDocument();
  const input = screen.getByRole<HTMLInputElement>("textbox");
  expect(input.value.slice(input.selectionStart!, input.selectionEnd!)).toBe(URL);
});
