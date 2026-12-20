import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("brings a day's periods back when it is unticked and ticked again", () => {
    render(<WeekEditor initial={WEEK} />);
    const day = screen.getByRole("checkbox", { name: /manage.schoolDay Sunday/ });
    fireEvent.click(day);
    expect(screen.queryAllByDisplayValue("08:50")).toHaveLength(0);
    fireEvent.click(day);
    expect(screen.getAllByDisplayValue("08:50")).toHaveLength(1);
    expect(screen.getAllByDisplayValue("10:25")).toHaveLength(1);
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
