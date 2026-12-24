import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { YearCalendarGrid } from "@/components/YearCalendarGrid";
import type { CalendarChip, CalendarMonth } from "@/lib/views/calendar";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, number>) =>
    values?.count === undefined ? key : `${key}:${values.count}`,
}));

const scrollIntoView = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-15T09:00:00.000Z"));
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("current period scrolling", () => {
  it("shows the current calendar month and switches months with arrows", async () => {
    render(
      <YearCalendarGrid
        months={[calendarMonth(9), calendarMonth(10), calendarMonth(11)]}
        yearLabel="2026"
        schoolName="Demo"
      />,
    );

    expect(screen.getByRole("heading", { name: "10 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "9 2026" })).not.toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "previousMonth" }));

    expect(screen.getByRole("heading", { name: "9 2026" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "backToToday" }));

    expect(screen.getByRole("heading", { name: "10 2026" })).toBeInTheDocument();
  });

  it("opens a month-year picker from the month heading", () => {
    render(
      <YearCalendarGrid
        months={[
          calendarMonth(9),
          calendarMonth(10),
          calendarMonth(11),
          calendarMonth(12),
          calendarMonth(1, 2027),
        ]}
        yearLabel="2026-2027"
        schoolName="Demo"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "10 2026" }));

    expect(screen.getByRole("listbox", { name: "chooseMonth" })).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });

    fireEvent.click(screen.getByRole("option", { name: "1 2027" }));

    expect(screen.getByRole("heading", { name: "1 2027" })).toBeInTheDocument();
  });

  it("opens a new event from the monthly day cell when editing is allowed", () => {
    const onDayClick = vi.fn();
    render(
      <YearCalendarGrid
        months={[calendarMonthWithDay()]}
        yearLabel="2026"
        schoolName="Demo"
        onDayClick={onDayClick}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "newEventOnDate" }));

    expect(onDayClick).toHaveBeenCalledWith("2026-10-15");
  });

  it("keeps the calendar day hover treatment in read-only mode", () => {
    render(
      <YearCalendarGrid months={[calendarMonthWithDay()]} yearLabel="2026" schoolName="Demo" />,
    );

    expect(screen.getByText("15").closest(".calendar-day")).toHaveClass("hover:bg-blue-50");
  });

  it("marks today's date in the monthly calendar", () => {
    render(
      <YearCalendarGrid months={[calendarMonthWithDay()]} yearLabel="2026" schoolName="Demo" />,
    );

    expect(screen.getByText("15").closest("[aria-current='date']")).not.toBeNull();
  });

  it("opens an existing monthly event for editing without opening a new event", () => {
    const onDayClick = vi.fn();
    const onEventClick = vi.fn();
    render(
      <YearCalendarGrid
        months={[calendarMonthWithDay([calendarChip()])]}
        yearLabel="2026"
        schoolName="Demo"
        onDayClick={onDayClick}
        onEventClick={onEventClick}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "טיול" }));

    expect(onEventClick).toHaveBeenCalledWith("event-1");
    expect(onDayClick).not.toHaveBeenCalled();
  });

  it("opens the day view from a day with events and from its hidden-events line", () => {
    const onDayClick = vi.fn();
    const onDayOpen = vi.fn();
    const events = [1, 2, 3, 4, 5].map((n) => ({ ...calendarChip(), id: `event-${n}` }));
    render(
      <YearCalendarGrid
        months={[calendarMonthWithDay(events)]}
        yearLabel="2026"
        schoolName="Demo"
        onDayClick={onDayClick}
        onDayOpen={onDayOpen}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "showDay" }));
    fireEvent.click(screen.getByRole("button", { name: "more:1" }));

    expect(onDayOpen.mock.calls).toEqual([["2026-10-15"], ["2026-10-15"]]);
    expect(onDayClick).not.toHaveBeenCalled();
  });

  it("still starts a new event from an empty day, and offers guests nothing to click there", () => {
    const onDayClick = vi.fn();
    const props = { months: [calendarMonthWithDay()], yearLabel: "2026", schoolName: "Demo", onDayOpen: vi.fn() };
    const { rerender } = render(<YearCalendarGrid {...props} onDayClick={onDayClick} />);

    fireEvent.click(screen.getByRole("button", { name: "newEventOnDate" }));
    expect(onDayClick).toHaveBeenCalledWith("2026-10-15");

    rerender(<YearCalendarGrid {...props} />);
    expect(screen.queryByRole("button", { name: "newEventOnDate" })).toBeNull();
    expect(screen.queryByRole("button", { name: "showDay" })).toBeNull();
  });

  it("renders a multi-day segment across its projected calendar columns", () => {
    const onEventClick = vi.fn();
    render(
      <YearCalendarGrid
        months={[calendarMonthWithSegment()]}
        yearLabel="2026"
        schoolName="Demo"
        onEventClick={onEventClick}
      />,
    );

    const bar = screen.getByRole("button", { name: "טיול" });
    expect(bar).toHaveAttribute("data-calendar-segment", "true");
    expect(bar).toHaveStyle({ gridColumn: "2 / 5" });

    fireEvent.click(bar);

    expect(onEventClick).toHaveBeenCalledWith("event-1");
  });
});

function calendarMonth(monthIndex: number, year = 2026): CalendarMonth {
  return {
    year,
    monthIndex,
    weeks: [{ days: Array.from({ length: 7 }, () => null), segments: [], laneCount: 0 }],
  };
}

function calendarMonthWithDay(events: CalendarChip[] = []) {
  return {
    year: 2026,
    monthIndex: 10,
    weeks: [
      {
        days: [
          null,
          {
            date: "2026-10-15",
            dayOfMonth: 15,
            weekday: 4,
            inMonth: true,
            events,
          },
          null,
          null,
          null,
          null,
          null,
        ],
        segments: [],
        laneCount: 0,
      },
    ],
  } satisfies CalendarMonth;
}

function calendarMonthWithSegment(): CalendarMonth {
  return {
    year: 2026,
    monthIndex: 10,
    weeks: [
      {
        days: Array.from({ length: 7 }, () => null),
        segments: [
          {
            ...calendarChip(),
            startColumn: 1,
            endColumn: 3,
            lane: 0,
            continuesBefore: false,
            continuesAfter: false,
          },
        ],
        laneCount: 1,
      },
    ],
  };
}

function calendarChip() {
  return {
    id: "event-1",
    eventId: "event-1",
    title: "טיול",
    eventTypeKey: "trip",
    eventTypeLabelHe: "טיול",
    eventTypeColor: "#0ea5e9",
    eventTypeGlyph: "compass",
    grades: [7],
    status: "approved" as const,
    isCanceled: false,
    isUpdated: false,
  };
}

