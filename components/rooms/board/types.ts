import type { Week } from "@/lib/rooms/week-schema";

/** One of the caller's upcoming bookings, as `GET /api/v1/rooms/bookings?mine=1` returns it. */
export interface MyBooking {
  groupId: string;
  seriesId?: string | null;
  roomId: string;
  roomName: string;
  date: string;
  periods: number[];
  note: string | null;
}

/** Fixed for the page's lifetime: who is looking and the school's calendar frame. */
export interface BoardContext {
  week: Week | null;
  /** Jerusalem "today" and wall-clock time when the page was rendered. */
  today: string;
  nowTime: string;
  /** The date `/rooms` opens on with no `?date=` (the next school day once today is over). */
  defaultDate: string;
  canManage: boolean;
  readOnly: boolean;
  /** Latest end date of a weekly repeat (the active year's end); null hides the repeat option. */
  yearEnd: string | null;
}

/** Which room the booking panel is open on, and the period to start with (from a clicked cell). */
export interface SheetTarget {
  roomId: string;
  date: string;
  period?: number;
}
