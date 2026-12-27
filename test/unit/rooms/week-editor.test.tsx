import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeekEditor } from "@/components/rooms/WeekEditor";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
  useLocale: () => "en",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const p = (period: number, start: string, end: string) => ({ period, start, end });
const WEEK = { days: [{ day: 0, periods: [p(1, "08:00", "08:45"), p(2, "08:50", "09:35"), p(3, "09:40", "10:25")] }] };

describe("WeekEditor", () => {
  afterEach(cleanup);

  it("lets only the last period of a day be removed, so period numbers never shift", () => {
    render(<WeekEditor initial={WEEK} />);
    const removers = () => screen.queryAllByRole("button", { name: /manage.removePeriod/ });
    expect(removers().map((b) => b.getAttribute("aria-label"))).toEqual(["manage.removePeriod 3 Sunday"]);

    fireEvent.click(removers()[0]);
    expect(removers().map((b) => b.getAttribute("aria-label"))).toEqual(["manage.removePeriod 2 Sunday"]);
    expect(screen.getAllByDisplayValue("08:50")).toHaveLength(1);
  });

  it("takes a day out of the school week and back with the same hours", () => {
    render(<WeekEditor initial={{ days: [0, 1].map((day) => ({ day, periods: WEEK.days[0].periods })) }} />);
    const monday = screen.getByRole("button", { name: "Monday" });
    expect(monday).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(monday);
    expect(monday).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(monday);
    expect(screen.getByRole("button", { name: "manage.saveWeek" })).toBeDisabled();
  });

  it("folds days with other hours into one row, and saves the stored shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const friday = { day: 5, periods: [p(1, "08:00", "08:40")] };
    render(<WeekEditor initial={{ days: [...WEEK.days, { ...WEEK.days[0], day: 1 }, friday] }} />);
    const row = screen.getByRole("button", { name: /short_5.*manage.periodCount 1/ });
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    fireEvent.change(screen.getByDisplayValue("08:40"), { target: { value: "08:50" } });
    fireEvent.click(screen.getByRole("button", { name: "manage.saveWeek" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).week.days).toEqual([
      WEEK.days[0], { ...WEEK.days[0], day: 1 }, { day: 5, periods: [p(1, "08:00", "08:50")] },
    ]);
    vi.unstubAllGlobals();
  });

  it("keeps an unsaved new row open while its day is chosen, and offers the suggested week for saving", () => {
    render(<WeekEditor initial={WEEK} isNew />);
    expect(screen.getByRole("button", { name: "manage.saveWeek" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "manage.addException" }));
    fireEvent.click(screen.getByRole("button", { name: "manage.saveWeek" }));
    expect(screen.getByRole("alert")).toHaveTextContent("manage.chooseOtherDays");
    fireEvent.click(screen.getAllByRole("button", { name: "Friday" })[1]);
    expect(screen.getByRole("button", { name: /short_5/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("flags a period that starts before the previous one ends", () => {
    render(<WeekEditor initial={WEEK} />);
    fireEvent.change(screen.getByDisplayValue("08:50"), { target: { value: "08:30" } });
    const flagged = screen.getAllByDisplayValue(/./).filter((input) => input.getAttribute("aria-invalid") === "true");
    expect(flagged.map((input) => (input as HTMLInputElement).value)).toEqual(["08:30", "09:35"]);
  });
});

describe("parseTime24", () => {
  it("reads short and loose input as 24-hour time", async () => {
    const { parseTime24 } = await import("@/components/rooms/TimeField24");
    expect(parseTime24("8")).toBe("08:00");
    expect(parseTime24("830")).toBe("08:30");
    expect(parseTime24("1400")).toBe("14:00");
    expect(parseTime24("8:5")).toBe("08:05");
    expect(parseTime24("14.15")).toBe("14:15");
    expect(parseTime24("24:00")).toBeNull();
    expect(parseTime24("2pm")).toBeNull();
  });
});
