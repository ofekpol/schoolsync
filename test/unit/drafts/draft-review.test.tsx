import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import messages from "@/messages/he.json";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { DraftReview } from "@/components/drafts/DraftReview";
import type { ReviewDraft } from "@/lib/events/draft-review";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const fetchMock = vi.fn();

function draft(n: number, fields: Partial<ReviewDraft> = {}): ReviewDraft {
  return {
    id: uuid(n), version: 1, title: `אירוע ${n}`, description: null, responsible: null, grades: [9, 10],
    startDate: "2027-01-12", endDate: "2027-01-12", startTime: "10:00", endTime: "11:30", allDay: false,
    eventType: { id: "t", key: "exam", labelHe: "מבחן", colorHex: "#1f77b4", glyph: "מ" },
    missing: [], allowed: true, conflicts: [], ...fields,
  };
}

const page = (drafts: ReviewDraft[]) => (
  <NextIntlClientProvider locale="he" messages={{ common: messages.common, draftReview: messages.draftReview }}><DraftReview drafts={drafts} /></NextIntlClientProvider>
);
const answer = (results: { id: string; status: string }[]) => fetchMock.mockResolvedValue(Response.json({ results }));
const box = (name: string) => screen.getByRole("checkbox", { name });
const row = (text: string) => within(screen.getByText(text).closest("li")!);

afterEach(cleanup);
beforeEach(() => {
  refresh.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

it("shows what becomes public and starts with nothing selected", () => {
  render(page([draft(1, { description: "להביא מחשבון", responsible: "דנה" })]));
  for (const text of ["יום שלישי, 12 בינואר 2027", "10:00–11:30", "ט, י", "מבחן", "דנה", "להביא מחשבון"]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(box("אירוע 1")).toHaveProperty("checked", false);
  expect(screen.getByRole("button", { name: "פרסום" })).toHaveProperty("disabled", true);
});

it("selects only ready drafts and sends the versions on screen", async () => {
  answer([{ id: uuid(1), status: "published" }, { id: uuid(2), status: "published" }]);
  render(page([draft(1), draft(2, { version: 4 }), draft(3, { missing: ["time", "grades"], grades: [] }), draft(4, { allowed: false })]));
  expect(screen.queryByRole("checkbox", { name: "אירוע 3" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "אירוע 4" })).toBeNull();
  expect(row("אירוע 3").getByText("חסר: תאריך ושעה, שכבות")).toBeTruthy();
  expect(row("אירוע 3").getByRole("link").getAttribute("href")).toBe(`/events/new?resumeId=${uuid(3)}&from=drafts`);
  await userEvent.click(box("סימון כל הטיוטות המוכנות"));
  await userEvent.click(screen.getByRole("button", { name: "פרסום 2 אירועים" }));
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
    drafts: [{ id: uuid(1), version: 1 }, { id: uuid(2), version: 4 }],
  });
  expect(await screen.findByText("פורסמו 2 אירועים")).toBeTruthy();
  expect(refresh).toHaveBeenCalled();
});

it("keeps a changed draft, marks the difference and asks to select it again", async () => {
  answer([{ id: uuid(1), status: "published" }, { id: uuid(2), status: "changed" }]);
  const view = render(page([draft(1), draft(2)]));
  await userEvent.click(box("אירוע 1"));
  await userEvent.click(box("אירוע 2"));
  await userEvent.click(screen.getByRole("button", { name: "פרסום 2 אירועים" }));
  await waitFor(() => expect(screen.queryByText("אירוע 1")).toBeNull());
  view.rerender(page([draft(2, { version: 2, startTime: "11:00", endTime: "12:30" })]));
  expect(screen.getByText("פורסם אירוע אחד")).toBeTruthy();
  expect(screen.getByText("אירוע אחד לא פורסם")).toBeTruthy();
  expect(row("אירוע 2").getByText("השתנה ולא פורסם")).toBeTruthy();
  expect(screen.getByText("11:00–12:30").parentElement?.className).toContain("bg-amber-100");
  expect(screen.getByText("ט, י").className).not.toContain("bg-amber-100");
  expect(box("אירוע 2")).toHaveProperty("checked", false);
});

it("drops a selection when the draft changes under it", async () => {
  const view = render(page([draft(1)]));
  await userEvent.click(box("אירוע 1"));
  view.rerender(page([draft(1, { version: 2 })]));
  expect(box("אירוע 1")).toHaveProperty("checked", false);
});

it("names a draft that is no longer there", async () => {
  answer([{ id: uuid(1), status: "gone" }]);
  const view = render(page([draft(1)]));
  await userEvent.click(box("אירוע 1"));
  await userEvent.click(screen.getByRole("button", { name: "פרסום אירוע אחד" }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  view.rerender(page([]));
  expect(screen.getByText("אירוע אחד לא פורסם · כבר לא טיוטה: אירוע 1")).toBeTruthy();
  expect(screen.getByText("אין טיוטות לבדיקה")).toBeTruthy();
});

it("refreshes the list when no usable answer arrives", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  render(page([draft(1)]));
  await userEvent.click(box("אירוע 1"));
  await userEvent.click(screen.getByRole("button", { name: "פרסום אירוע אחד" }));
  expect(await screen.findByText(messages.draftReview.requestFailed)).toBeTruthy();
  expect(refresh).toHaveBeenCalled();
});

it("shows conflicts before anything is selected, and does not block", () => {
  const conflict = { id: "c", kind: "overlap" as const, title: "סיור", grades: [9], isDraft: true, startDate: "2027-01-12", endDate: "2027-01-12", startTime: "09:00", endTime: "13:00", allDay: false };
  render(page([draft(1, { conflicts: [conflict] })]));
  expect(screen.getByText(/חופף: סיור \(טיוטה\) · .*09:00–13:00.* · ט/)).toBeTruthy();
  expect(box("אירוע 1")).toHaveProperty("disabled", false);
});
