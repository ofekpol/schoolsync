import { describe, expect, it } from "vitest";
import { groupMyBookings, roomsOf, selectionState } from "@/components/rooms/board/my-bookings-groups";
import type { MyBooking } from "@/components/rooms/board/types";

const LAB = "00000000-0000-4000-8000-00000000000a";
const LIB = "00000000-0000-4000-8000-00000000000b";
const SERIES = "00000000-0000-4000-8000-0000000000aa";

function booking(groupId: string, roomId: string, date: string, seriesId: string | null = null): MyBooking {
  return { groupId, seriesId, roomId, roomName: roomId === LAB ? "מעבדה" : "ספרייה", date, periods: [2], note: null };
}

describe("groupMyBookings", () => {
  it("gathers a series into one group and one-off bookings by room, in order of the next date", () => {
    const groups = groupMyBookings([
      booking("g1", LIB, "2026-12-08"),
      booking("g2", LAB, "2026-12-08", SERIES),
      booking("g3", LAB, "2026-12-09"),
      booking("g4", LAB, "2026-12-15", SERIES),
      booking("g5", LIB, "2026-12-20"),
    ]);
    expect(groups.map((g) => [g.key, g.bookings.map((b) => b.groupId)])).toEqual([
      [`room:${LIB}`, ["g1", "g5"]],
      [`series:${SERIES}`, ["g2", "g4"]],
      [`room:${LAB}`, ["g3"]],
    ]);
    expect(groups[1].seriesId).toBe(SERIES);
  });
});

describe("roomsOf", () => {
  it("counts bookings per room, sorted by name", () => {
    expect(roomsOf([booking("a", LAB, "2026-12-08"), booking("b", LIB, "2026-12-08"), booking("c", LAB, "2026-12-09")])).toEqual([
      { roomId: LAB, roomName: "מעבדה", count: 2 },
      { roomId: LIB, roomName: "ספרייה", count: 1 },
    ]);
  });
});

describe("selectionState", () => {
  it("says none, some or all", () => {
    expect(selectionState(["a", "b"], new Set())).toBe("none");
    expect(selectionState(["a", "b"], new Set(["b", "z"]))).toBe("some");
    expect(selectionState(["a", "b"], new Set(["a", "b"]))).toBe("all");
  });
});
