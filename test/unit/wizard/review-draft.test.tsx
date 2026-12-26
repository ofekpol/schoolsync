import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import messages from "@/messages/he.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { WizardShell } from "@/components/wizard/WizardShell";

const { common, grades, wizard, recurrence } = messages;
const TYPE = { id: "t1", key: "trip", labelHe: "טיול", labelEn: "Trip", colorHex: "#1f77b4", glyph: "T", sortOrder: 1 };
const DRAFT = { title: "טיול", eventTypeId: "t1", grades: [8], startAt: "2027-03-09T08:00:00+02:00", endAt: "2027-03-09T15:00:00+02:00", allDay: false };
const fetchMock = vi.fn();

function open(draft: Record<string, unknown>, returnTo?: "/events/drafts") {
  render(
    <NextIntlClientProvider locale="he" messages={{ common, grades, wizard, recurrence }}>
      <WizardShell eventTypes={[TYPE] as never} allowedGrades={[8]} resumeDraft={draft} resumeId="d1" maxRepeatUntil="2027-07-31" returnTo={returnTo} />
    </NextIntlClientProvider>,
  );
}

async function publish() {
  await userEvent.click(screen.getByRole("button", { name: "פרסם אירוע" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/events/d1/submit");
  return JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
}

afterEach(cleanup);
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
});

it("publishes without a description the teacher cleared", async () => {
  open({ ...DRAFT, description: "להתקשר לדנה" });
  await userEvent.clear(screen.getByLabelText("תיאור", { selector: "textarea" }));
  expect((await publish()).description).toBe("");
});

it("sends empty fields too, so text added to the draft meanwhile is not published unseen", async () => {
  open(DRAFT);
  expect(await publish()).toMatchObject({ description: "", location: "" });
});

it("goes back to the list of drafts it was opened from", async () => {
  open(DRAFT, "/events/drafts");
  await publish();
  await waitFor(() => expect(push).toHaveBeenCalledWith("/events/drafts"));
});
