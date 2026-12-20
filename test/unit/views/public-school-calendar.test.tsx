import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicSchoolCalendar } from "@/components/public/PublicSchoolCalendar";
import type { PublicViewerEvent } from "@/lib/views/public-viewer";

vi.mock("next/navigation", () => ({
  usePathname: () => "/token",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    key === "weekLabel" ? `week ${values?.week ?? ""}` : key,
  useLocale: () => "he",
}));

vi.mock("@/components/RouteProgress", () => ({
  useRouteProgress: () => vi.fn(),
}));

vi.mock("@/components/YearCalendarGrid", () => ({
  YearCalendarGrid: () => <div data-testid="year-calendar-grid" />,
}));

const SIGNATURE = "1:1:now";

const event: PublicViewerEvent = {
  id: "event-1",
  title: "טיול",
  startAt: "2026-11-03T06:00:00.000Z",
  endAt: "2026-11-03T09:00:00.000Z",
  allDay: false,
  description: null,
  location: null,
  eventTypeId: "type-1",
  eventTypeKey: "trip",
  eventTypeLabelHe: "טיול",
  eventTypeColor: "#0ea5e9",
  eventTypeGlyph: "compass",
  grades: [7, 8],
  status: "approved",
  isCanceled: false,
  isUpdated: false,
};

function renderCalendar(view: "weekly" | "monthly") {
  return render(
    <PublicSchoolCalendar
      accessToken="demo-school"
      schoolName="Demo School"
      view={view}
      weekStartIso="2026-11-01T00:00:00.000Z"
      selectedGrades={[]}
      year={{ label: "2026", startDate: "2026-09-01", endDate: "2027-07-31" }}
      gradeColors={{}}
      initialEvents={[event]}
      initialEventsSignature={SIGNATURE}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-01T09:00:00.000Z"));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ signature: SIGNATURE }), { status: 200 })),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("PublicSchoolCalendar", () => {
  it("shows the staff weekly/monthly toggle with no way to create events", () => {
    renderCalendar("monthly");
    expect(screen.getByRole("button", { name: "viewWeekly" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "viewMonthly" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "newEvent" })).toBeNull();
    expect(screen.getByTestId("year-calendar-grid")).toBeTruthy();
  });

  it("links the header login button straight to /auth/login", () => {
    renderCalendar("monthly");
    expect(screen.getByRole("link", { name: "login" }).getAttribute("href")).toBe("/auth/login");
  });

  it("stays on the paged-to week through background polls that find no changes", async () => {
    renderCalendar("weekly");
    const nav = screen.getByLabelText("weeklyPeriodNavigation");
    const firstHeading = within(nav).getByRole("heading").textContent;

    fireEvent.click(within(nav).getByRole("button", { name: "nextWeek" }));
    const pagedHeading = within(nav).getByRole("heading").textContent;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16_000);
    });

    expect(fetch).toHaveBeenCalled();
    expect(pagedHeading).not.toBe(firstHeading);
    expect(within(nav).getByRole("heading").textContent).toBe(pagedHeading);
  });
});
