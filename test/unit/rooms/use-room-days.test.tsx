import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRoomDays } from "@/components/rooms/board/use-room-days";
import type { DayView } from "@/lib/rooms/day";

const day = (date: string, name: string): DayView => ({
  date, periods: [], rooms: [{ id: "00000000-0000-4000-8000-000000000001", name, cells: [] }],
});
const response = (view: DayView) => new Response(JSON.stringify(view));

describe("useRoomDays", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("drops a failed day's error on the way back to a day that loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    const { result, rerender } = renderHook(({ date }) => useRoomDays(day("2026-12-01", "today"), date), {
      initialProps: { date: "2026-12-01" },
    });
    rerender({ date: "2026-12-08" });
    await waitFor(() => expect(result.current.failed).toBe(true));
    rerender({ date: "2026-12-01" });
    await waitFor(() => expect(result.current.failed).toBe(false));
  });

  it("does not keep a day that was requested before a booking and arrived after it", async () => {
    let answerPrefetch: (res: Response) => void = () => undefined;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answerPrefetch = resolve)))
      .mockResolvedValueOnce(response(day("2026-12-01", "today, booked")))
      .mockResolvedValueOnce(response(day("2026-12-08", "next week, booked")));
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(({ date }) => useRoomDays(day("2026-12-01", "today"), date), {
      initialProps: { date: "2026-12-01" },
    });
    act(() => result.current.prefetch(["2026-12-08"]));
    await act(() => result.current.reload());
    await act(async () => answerPrefetch(response(day("2026-12-08", "next week, stale"))));
    rerender({ date: "2026-12-08" });
    await waitFor(() => expect(result.current.day.rooms[0].name).toBe("next week, booked"));
  });

  it("keeps a drawn day as it was when a background refresh fails, but says so when a reload does", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    const { result } = renderHook(() => useRoomDays(day("2026-12-01", "today"), "2026-12-01"));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.failed).toBe(false);
    await act(() => result.current.reload());
    expect(result.current.failed).toBe(true);
  });
});
