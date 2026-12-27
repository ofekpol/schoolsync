import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GanttWeekly } from "@/components/Gantt/GanttWeekly";
import { buildWeeklyModel } from "@/lib/views/gantt-weekly";

const translations: Record<string, string> = {
  button: "ייצוא",
  shortButton: "ייצוא",
  modalTitle: "חיבור ל-Google Calendar",
  intro: "צור קישור פרטי ליומן עם כל האירועים שמותר לך לראות בבית הספר.",
  googleInstructions: "העתק את הקישור והוסף אותו ב-Google Calendar דרך הוספת יומן ← מכתובת URL.",
  syncNote: "Google Calendar מסתנכרן אוטומטית, אבל עדכונים עשויים להופיע רק אחרי כמה שעות.",
  createUrl: "צור קישור ליומן",
  creatingUrl: "יוצר קישור...",
  urlLabel: "קישור היומן שלך",
  copy: "העתק",
  copied: "הועתק",
  loginRequiredTitle: "צריך להתחבר",
  loginRequiredBody: "התחבר כדי ליצור קישור פרטי ל-Google Calendar.",
  loginAction: "התחברות",
  errorGeneric: "אירעה שגיאה",
  close: "סגור",
  mobileWeekList: "רשימת השבוע",
  mobileNewEventOnDate: "אירוע חדש",
  mobileNoEvents: "אין אירועים",
  weeklyPeriodNavigation: "weeklyPeriodNavigation",
  previousWeek: "שבוע קודם",
  nextWeek: "שבוע הבא",
  backToToday: "חזור להיום",
};

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, string>) => {
    if (key === "weekLabel") return `שבוע ${values?.week ?? ""}`;
    return translations[key] ?? key;
  },
}));

vi.mock("@/components/RouteProgress", () => ({
  useRouteProgress: () => vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("GanttWeekly toolbar", () => {
  it("does not render a duplicate calendar export action", () => {
    const model = buildWeeklyModel(
      new Date(Date.UTC(2026, 6, 7)),
      [],
      [7, 8],
      new Date(Date.UTC(2026, 6, 7)),
    );

    render(
      <GanttWeekly
        model={model}
        events={[]}
        navigationMode="local"
      />,
    );

    expect(screen.queryByRole("button", { name: "ייצוא" })).not.toBeInTheDocument();
  });

  it("renders a mobile weekly list whose event buttons use the existing selection handler", async () => {
    const user = userEvent.setup();
    const onEventClick = vi.fn();
    const event = {
      id: "event-1",
      title: "Trip day",
      startAt: "2026-07-07T08:00:00.000Z",
      endAt: "2026-07-07T10:00:00.000Z",
      allDay: false,
      description: null,
      location: null,
      eventTypeId: "type-1",
      eventTypeKey: "trip",
      eventTypeLabelHe: "טיול",
      eventTypeColor: "#1f77b4",
      eventTypeGlyph: "T",
      grades: [7],
    };
    const model = buildWeeklyModel(
      new Date(Date.UTC(2026, 6, 7)),
      [{ ...event, startAt: new Date(event.startAt), endAt: new Date(event.endAt) }],
      [7, 8],
      new Date(Date.UTC(2026, 6, 7)),
    );

    render(
      <GanttWeekly
        model={model}
        events={[event]}
        navigationMode="local"
        onEventClick={onEventClick}
      />,
    );

    const mobileList = screen.getByLabelText("רשימת השבוע");
    await user.click(within(mobileList).getByRole("button", { name: "Trip day" }));

    expect(onEventClick).toHaveBeenCalledWith("event-1");
  });

  it("passes the zero-padded date of the clicked day, on desktop and on mobile", () => {
    const onDayClick = vi.fn();
    const sunday = new Date(Date.UTC(2026, 7, 30));
    const model = buildWeeklyModel(sunday, [], [7], sunday);

    const { container } = render(
      <GanttWeekly model={model} events={[]} navigationMode="local" onDayClick={onDayClick} />,
    );

    const mobileList = screen.getByLabelText("רשימת השבוע");
    const mobileDays = within(mobileList).getAllByRole("button", { name: "אירוע חדש" });
    const desktopDays = [...container.querySelectorAll<HTMLElement>("button[data-date-status]")]
      .filter((button) => !mobileList.contains(button));
    fireEvent.click(desktopDays[2]!);
    fireEvent.click(mobileDays[2]!);

    expect(onDayClick.mock.calls).toEqual([["2026-09-01"], ["2026-09-01"]]);
  });

  it("draws a bar exactly as wide as the model says, so it cannot spill into the next day", () => {
    const weekStart = new Date(Date.UTC(2026, 7, 30));
    const evening = {
      id: "evening", title: "Parents evening", startAt: new Date("2026-09-01T19:00:00+03:00"), endAt: new Date("2026-09-01T20:30:00+03:00"),
      allDay: false, description: null, location: null, eventTypeKey: "trip", eventTypeLabelHe: "trip", eventTypeColor: "#000", eventTypeGlyph: "T", grades: [7],
    };
    const model = buildWeeklyModel(weekStart, [evening], [7], weekStart);
    const { container } = render(<GanttWeekly model={model} events={[]} navigationMode="local" />);

    const bar = container.querySelector<HTMLElement>("button[data-color-kind]")!;
    expect(bar.style.width).toBe(`${model.rows[0].bars[0].widthPct}%`);
    expect(bar.style.minWidth).toBe("");
  });

  it("grows a grade's row and its label together when five events stack, so none covers the next grade", () => {
    const weekStart = new Date(Date.UTC(2026, 7, 30));
    const events = [1, 2, 3, 4, 5].map((n) => ({
      id: `e${n}`, title: `Event ${n}`, startAt: new Date("2026-09-01T19:00:00+03:00"), endAt: new Date("2026-09-01T20:30:00+03:00"),
      allDay: false, description: null, location: null, eventTypeKey: "trip", eventTypeLabelHe: "trip", eventTypeColor: "#000", eventTypeGlyph: "T", grades: [7],
    }));
    const { container } = render(
      <GanttWeekly model={buildWeeklyModel(weekStart, events, [7, 8], weekStart)} events={[]} navigationMode="local" />,
    );

    const bars = [...container.querySelectorAll<HTMLElement>("button[data-color-kind]")];
    const lowest = Math.max(...bars.map((bar) => parseFloat(bar.style.top) + parseFloat(bar.style.height)));
    const row = bars[0]!.parentElement!.parentElement!;
    expect(bars).toHaveLength(5);
    expect(parseFloat(row.style.height)).toBeGreaterThan(lowest);
    expect(container.querySelector<HTMLElement>("[data-grade-labels]")!.style.gridTemplateRows).toBe(`${row.style.height} 116px`);
  });

  it("centers the weekly date label between previous and next week buttons", () => {
    const model = buildWeeklyModel(
      new Date(Date.UTC(2026, 6, 7)),
      [],
      [7, 8],
      new Date(Date.UTC(2026, 6, 7)),
    );

    render(<GanttWeekly model={model} events={[]} navigationMode="local" />);

    const nav = screen.getByLabelText("weeklyPeriodNavigation");
    expect(within(nav).getByRole("button", { name: "שבוע קודם" })).toHaveTextContent("‹");
    expect(within(nav).getByRole("heading", { name: "שבוע 7–13 ביולי" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "שבוע הבא" })).toHaveTextContent("›");
    expect(within(nav).getByRole("button", { name: "חזור להיום" })).toBeInTheDocument();
    expect(nav).toHaveClass("justify-center");
  });

  it("keeps the paged-to week when re-rendered with a rebuilt model for the same week", () => {
    const buildModel = () =>
      buildWeeklyModel(
        new Date(Date.UTC(2026, 6, 5)),
        [],
        [7, 8],
        new Date(Date.UTC(2026, 6, 7)),
      );
    const { rerender } = render(
      <GanttWeekly model={buildModel()} events={[]} navigationMode="local" />,
    );
    const nav = screen.getByLabelText("weeklyPeriodNavigation");

    fireEvent.click(within(nav).getByRole("button", { name: "שבוע הבא" }));
    const pagedHeading = within(nav).getByRole("heading").textContent;
    rerender(<GanttWeekly model={buildModel()} events={[]} navigationMode="local" />);

    expect(within(nav).getByRole("heading").textContent).toBe(pagedHeading);
    expect(pagedHeading).toBe("שבוע 12–18 ביולי");
  });

  it("jumps from another week back to the current week", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-08T09:00:00.000Z"));
    window.history.replaceState(null, "", "/dashboard?week=2026-08-02&grades=7");
    const model = buildWeeklyModel(
      new Date(Date.UTC(2026, 7, 2)),
      [],
      [7, 8],
      new Date(Date.UTC(2026, 6, 8)),
    );

    render(<GanttWeekly model={model} events={[]} navigationMode="local" />);

    fireEvent.click(screen.getByRole("button", { name: "חזור להיום" }));

    expect(window.location.pathname).toBe("/dashboard");
    expect(window.location.search).toContain("week=2026-07-05");
    expect(window.location.search).toContain("grades=7");
  });
});
