import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomDayBooking } from "@/components/rooms/RoomDayBooking";
import type { Cell } from "@/lib/rooms/day";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values && "count" in values ? `${key}:${String(values.count)}` : key,
  useLocale: () => "he",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const ROOM = "00000000-0000-4000-8000-00000000000a";
const GROUP = "00000000-0000-4000-8000-0000000000bb";
const SERIES = "00000000-0000-4000-8000-0000000000cc";
const DATE = "2026-12-23";
const periods = [
  { period: 1, start: "08:00", end: "08:45" },
  { period: 2, start: "08:50", end: "09:35" },
];
const free = (period: number): Cell => ({ period, state: "free", released: false, over: false });
const inSeries: Cell = {
  period: 1, state: "booked", groupId: GROUP, seriesId: SERIES, staffName: "דנה", note: null, mine: true, over: false,
};

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderForm(cells: Cell[], onBooked?: () => void) {
  render(
    <RoomDayBooking roomId={ROOM} roomName="ספרייה" date={DATE} dateLabel="יום רביעי" periods={periods} cells={cells}
      initialPeriod={2} canManage={false} readOnly={false} onChanged={vi.fn()} onBooked={onBooked} maxRepeatUntil="2027-01-20" />,
  );
}

describe("RoomDayBooking", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("hands a saved booking to the panel's owner, with what was booked", async () => {
    fetchMock.mockResolvedValue(json({ groupId: GROUP }, 201));
    const onBooked = vi.fn();
    renderForm([free(1), free(2)], onBooked);
    fireEvent.click(screen.getByRole("button", { name: "book" }));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith({ text: "bookedOk", detail: "summary" }));
  });

  it("without a panel, keeps skipped dates on screen until dismissed", async () => {
    fetchMock.mockResolvedValue(json({ seriesId: SERIES, booked: [DATE], skipped: [{ date: "2026-12-30", reason: "booked" }] }, 201));
    renderForm([free(1), free(2)]);
    fireEvent.click(screen.getByRole("checkbox", { name: "repeat" }));
    fireEvent.click(screen.getByRole("button", { name: "book" }));
    expect(await screen.findByText(/skip.booked/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "dismiss" }));
    expect(screen.queryByText(/skip.booked/)).toBeNull();
  });

  it("shows an error in the pinned area, next to the button", async () => {
    fetchMock.mockResolvedValue(json({ error: "slot_taken" }, 409));
    renderForm([free(1), free(2)], vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "book" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("errors.slot_taken");
    expect(alert.parentElement).toContainElement(screen.getByRole("button", { name: "book" }));
  });

  it.each([
    ["scope.one", ""],
    ["scope.following", "?scope=following"],
    ["scope.series", "?scope=series"],
  ])("cancels a series date with %s", async (choice, query) => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    renderForm([inSeries, free(2)]);
    fireEvent.click(screen.getByRole("button", { name: "cancelMineRange" }));
    fireEvent.click(screen.getByRole("radio", { name: choice }));
    fireEvent.click(screen.getByRole("button", { name: "cancelYes" }));
    await waitFor(() => expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/rooms/bookings/${GROUP}${query}`));
  });

  it("counts only the dates an edit will book, without the ones canceled on their own", async () => {
    fetchMock.mockResolvedValue(json({
      id: SERIES, roomId: ROOM, startDate: DATE, periods: [1], note: null, days: [3], intervalWeeks: 1,
      until: "2027-01-20", canceledDates: ["2027-01-06"],
    }));
    renderForm([inSeries, free(2)]);
    fireEvent.click(screen.getByRole("button", { name: "editSeries" }));
    expect(await screen.findByText("summary:4")).toBeInTheDocument();
  });
});
