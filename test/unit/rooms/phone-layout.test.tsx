import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardFilters } from "@/components/rooms/board/BoardFilters";
import type { RoomsFilters } from "@/components/rooms/board/rooms-query";
import { WeeklySlotsGrid } from "@/components/rooms/WeeklySlotsGrid";

vi.mock("next-intl", () => {
  // One function for every render, as in next-intl: effects depend on it.
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key;
  return { useLocale: () => "en", useTranslations: () => t };
});

const PERIODS = [{ period: 1, start: "08:00", end: "08:45" }, { period: 2, start: "08:50", end: "09:35" }];
const NONE: RoomsFilters = { date: "2026-12-27", periods: [], view: "all", q: "" };

describe("BoardFilters on a phone", () => {
  afterEach(cleanup);
  const show = (filters: Partial<RoomsFilters>) => {
    const onChange = vi.fn();
    render(<BoardFilters filters={{ ...NONE, ...filters }} today="2026-12-22" yearEnd={null} periods={PERIODS} onChange={onChange} />);
    return onChange;
  };

  it("opens the other filters from one button", () => {
    show({});
    const button = screen.getByRole("button", { name: "board.filters" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  it("counts the filters hidden behind the button, not the one beside it", () => {
    show({ view: "free" });
    expect(screen.getByRole("button", { name: "board.filters" })).toBeInTheDocument();
    cleanup();
    show({ view: "mine", periods: [1, 2], q: "lab" });
    expect(screen.getByRole("button", { name: "board.filtersActive 3" })).toBeInTheDocument();
  });

  it("turns the free toggle on and off", () => {
    const on = show({});
    fireEvent.click(screen.getByRole("button", { name: "board.viewFree" }));
    expect(on).toHaveBeenCalledWith({ view: "free" });
    cleanup();
    const off = show({ view: "free" });
    fireEvent.click(screen.getByRole("button", { name: "board.viewFree", pressed: true }));
    expect(off).toHaveBeenCalledWith({ view: "all" });
  });
});

describe("WeeklySlotsGrid on a phone", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("switches day with the chips and closes the open cell", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ slots: [] })));
    const week = { days: [{ day: 0, periods: PERIODS }, { day: 1, periods: PERIODS }] };
    render(<WeeklySlotsGrid week={week} rooms={[{ id: "r1", name: "Lab" }] as never} staff={[]} />);
    const cell = screen.getByRole("button", { name: "manage.cellEmpty Sunday 1" });
    await waitFor(() => expect(cell).toBeEnabled());
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sunday" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Monday" }));
    expect(screen.getByRole("button", { name: "Monday" })).toHaveAttribute("aria-pressed", "true");
    expect(cell).toHaveAttribute("aria-pressed", "false");
  });
});
