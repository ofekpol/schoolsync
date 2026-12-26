import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { ConnectAgent } from "@/components/agents/ConnectAgent";
import messages from "@/messages/he.json";

const ADDRESS = "https://app.test/api/mcp";
const t = messages.agents;

function show(writeText: () => Promise<void> = async () => undefined) {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
  render(
    <NextIntlClientProvider locale="he" messages={{ agents: t }}>
      <ConnectAgent url={ADDRESS} />
    </NextIntlClientProvider>,
  );
  return { user, copy };
}

afterEach(cleanup);

it("opens Claude's connector window with our name and address filled in", () => {
  show();
  const link = new URL(screen.getByRole<HTMLAnchorElement>("link", { name: /Claude/ }).href);
  expect(link.origin + link.pathname).toBe("https://claude.ai/customize/connectors");
  expect(Object.fromEntries(link.searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "SchoolSync",
    connectorUrl: ADDRESS,
  });
});

it("copies a message for Muse that ends with the address", async () => {
  const { user, copy } = show();
  await user.click(screen.getByRole("button", { name: /Muse/ }));
  const message = screen.getByRole<HTMLTextAreaElement>("textbox").value;
  expect(copy).toHaveBeenCalledWith(message);
  expect(message.endsWith(`\n${ADDRESS}`)).toBe(true);
  expect(screen.getByRole("status")).toHaveTextContent(t.museCopied);
});

it("selects the Muse message when the browser blocks copying", async () => {
  const { user } = show(async () => Promise.reject(new Error("denied")));
  await user.click(screen.getByRole("button", { name: /Muse/ }));
  expect(await screen.findByText(t.copyFailed)).toBeInTheDocument();
  const field = screen.getByRole<HTMLTextAreaElement>("textbox");
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(field.value);
});

it("shows the address for another agent, one panel at a time", async () => {
  const { user } = show();
  const other = screen.getByRole("button", { name: t.other });
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Muse/ }));
  await user.click(other);
  expect(other).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("textbox")).toHaveValue(ADDRESS);
  await user.click(other);
  expect(other).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});
