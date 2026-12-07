import type { MyBooking } from "./types";

/** The caller's bookings gathered for managing: one weekly series, or the one-off bookings of one room. */
export interface BookingGroup {
  key: string;
  roomId: string;
  roomName: string;
  seriesId: string | null;
  /** By date, as the API sends them. */
  bookings: MyBooking[];
}

/**
 * Groups bookings by series, and the rest by room, in the order each group's next booking comes.
 * Input order (date, then period) is kept inside every group.
 */
export function groupMyBookings(bookings: MyBooking[]): BookingGroup[] {
  const groups = new Map<string, BookingGroup>();
  for (const booking of bookings) {
    const seriesId = booking.seriesId ?? null;
    const key = seriesId ? `series:${seriesId}` : `room:${booking.roomId}`;
    const group = groups.get(key);
    if (group) group.bookings.push(booking);
    else groups.set(key, { key, roomId: booking.roomId, roomName: booking.roomName, seriesId, bookings: [booking] });
  }
  return [...groups.values()];
}

/** Each room the caller has bookings in, with how many, by name. */
export function roomsOf(bookings: MyBooking[]): { roomId: string; roomName: string; count: number }[] {
  const rooms = new Map<string, { roomId: string; roomName: string; count: number }>();
  for (const { roomId, roomName } of bookings) {
    const room = rooms.get(roomId);
    if (room) room.count += 1;
    else rooms.set(roomId, { roomId, roomName, count: 1 });
  }
  return [...rooms.values()].sort((a, b) => a.roomName.localeCompare(b.roomName, "he"));
}

/** Whether none, some or all of `ids` are in `selected`. */
export function selectionState(ids: string[], selected: ReadonlySet<string>): "none" | "some" | "all" {
  const count = ids.filter((id) => selected.has(id)).length;
  if (count === 0) return "none";
  return count === ids.length ? "all" : "some";
}
