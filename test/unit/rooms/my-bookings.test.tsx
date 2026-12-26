import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyBookings } from "@/components/rooms/MyBookings";
import type { MyBooking } from "@/components/rooms/board/types";

vi.mock("next-intl", () => ({
  useLocale: () => "he",
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values && "count" in values ? `${key}:${String(values.count)}` : key,
}));

const LAB = "00000000-0000-4000-8000-00000000000a";
const LIB = "00000000-0000-4000-8000-00000000000b";
const SERIES = "00000000-0000-4000-8000-0000000000aa";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const bookings: MyBooking[] = [
  ...[8, 9, 10, 13, 14].map((day, i) => ({
    groupId: id(i + 1), seriesId: SERIES, roomId: LAB, roomName: "מעבדה", date: `2026-12-${String(day).padStart(2, "0")}`, periods: [2], note: null,
  })),
  { groupId: id(9), seriesId: null, roomId: LIB, roomName: "ספרייה", date: "2026-12-09", periods: [3, 4], note: null },
];

describe("MyBookings", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("folds a long series to one line and opens it on request", () => {
    render(<MyBookings bookings={bookings} week={null} onOpen={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.getAllByRole("checkbox", { name: "mineList.selectBooking" })).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { expanded: false })[0]);
    expect(screen.getAllByRole("checkbox", { name: "mineList.selectBooking" })).toHaveLength(6);
  });

  it("keeps an opened series open when cancels leave only a few dates", () => {
    const show = (list: MyBooking[]) => <MyBookings bookings={list} week={null} onOpen={vi.fn()} onChanged={vi.fn()} />;
    const { rerender } = render(show(bookings));
    fireEvent.click(screen.getAllByRole("button", { expanded: false })[0]);
    rerender(show(bookings.slice(2)));
    expect(screen.queryAllByRole("button", { expanded: false })).toHaveLength(0);
  });

  it("selects everything shown and cancels it in one request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ canceled: 6 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onChanged = vi.fn().mockResolvedValue(undefined);
    render(<MyBookings bookings={bookings} week={null} onOpen={vi.fn()} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "mineList.selectAll" }));
    fireEvent.click(screen.getByRole("button", { name: "mineList.cancelSelected:6" }));
    fireEvent.click(screen.getByRole("button", { name: "cancelYes" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/rooms/bookings/cancel");
    expect(JSON.parse(String(init.body))).toEqual({ groupIds: bookings.map((b) => b.groupId) });
    expect(new Set(onChanged.mock.calls[0][0] as string[])).toEqual(new Set(bookings.map((b) => b.date)));
  });

  it("shows a single booking as one row with its room and no checkboxes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<MyBookings bookings={bookings.slice(-1)} week={null} onOpen={vi.fn()} onChanged={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("listitem")).toHaveTextContent("ספרייה");
    fireEvent.click(screen.getByRole("button", { name: "cancelBookingIn" }));
    fireEvent.click(screen.getByRole("button", { name: "cancelYes" }));
    await waitFor(() => expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/rooms/bookings/${id(9)}`));
  });

  it("keeps a room with one date selectable as one row beside other bookings", () => {
    render(<MyBookings bookings={bookings} week={null} onOpen={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.queryByRole("checkbox", { name: "mineList.selectRoom" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "mineList.selectBooking" }));
    expect(screen.getByText("mineList.selected:1")).toBeInTheDocument();
  });

  it("filters to one room, and select-all then covers only that room", () => {
    render(<MyBookings bookings={bookings} week={null} onOpen={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: LIB } });
    fireEvent.click(screen.getByRole("checkbox", { name: "mineList.selectAll" }));
    expect(screen.getByText("mineList.selected:1")).toBeTruthy();
  });

  it("cancels a whole series through the series scope", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<MyBookings bookings={bookings} week={null} onOpen={vi.fn()} onChanged={vi.fn().mockResolvedValue(undefined)} />);
    fireEvent.click(screen.getByRole("button", { name: "mineList.cancelSeriesIn" }));
    fireEvent.click(screen.getByRole("button", { name: "cancelYes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/v1/rooms/bookings/${id(1)}?scope=series`);
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("DELETE");
  });
});
