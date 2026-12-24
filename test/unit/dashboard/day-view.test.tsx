import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardCalendar } from "@/components/dashboard/DashboardCalendar";
import { DEFAULT_GRADE_COLORS } from "@/lib/grade-colors";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    values?.date ? `${key} ${values.date}` : key,
  useLocale: () => "en",
}));

function event(id: string, title: string, startAt: string, endAt: string) {
  return {
    id, title, startAt, endAt,
    allDay: false,
    description: null,
    location: null,
    eventTypeId: "type-1",
    eventTypeKey: "trip",
    eventTypeLabelHe: "טיול",
    eventTypeColor: "#dc2626",
    eventTypeGlyph: "T",
    grades: [7],
    status: "approved" as const,
    isCanceled: false,
    isUpdated: false,
    canEdit: false,
  };
}

async function openDay(canCreateEvents: boolean) {
  const user = userEvent.setup();
  render(
    <DashboardCalendar
      title="title"
      view="monthly"
      events={[
        event("late", "Late", "2026-05-25T10:00:00.000Z", "2026-05-25T11:00:00.000Z"),
        event("early", "Early", "2026-05-25T05:00:00.000Z", "2026-05-25T06:00:00.000Z"),
      ]}
      calendarRange={{ label: "2026", startDate: "2026-05-01", endDate: "2026-05-31" }}
      schoolName="Demo School"
      eventTypes={[]}
      allowedGrades={[7]}
      selectedGrades={[]}
      gradeColors={DEFAULT_GRADE_COLORS}
      canCreateEvents={canCreateEvents}
    />,
  );
  await user.click(screen.getByRole("button", { name: "showDay 2026-05-25" }));
  return { user, dialog: screen.getByRole("dialog", { name: "Monday, May 25" }) };
}

afterEach(cleanup);

describe("DashboardCalendar day view", () => {
  it("lists the day in time order and returns to it after an event is closed", async () => {
    const { user, dialog } = await openDay(false);

    expect(within(dialog).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Early08:00–09:00"),
      expect.stringContaining("Late13:00–14:00"),
    ]);
    expect(within(dialog).queryByRole("button", { name: "newEventThisDay" })).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: /Early/ }));
    expect(screen.getByRole("dialog", { name: "Early" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Monday, May 25" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets editors start a new event on that day", async () => {
    const { user, dialog } = await openDay(true);

    await user.click(within(dialog).getByRole("button", { name: "newEventThisDay" }));

    expect(screen.queryByRole("dialog", { name: "Monday, May 25" })).toBeNull();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-05-25")).toBeInTheDocument();
  });
});
