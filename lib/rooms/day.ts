import { dayOfDate, type Week, type WeekPeriod } from "./week-schema";

/**
 * One room in one period of the day. Client-safe (shared by the API and the pages).
 * `over`: the period has ended (or the date is past), so nothing can be booked or cancelled there.
 * `released`: a free cell whose fixed weekly use was freed for this date only.
 */
export type Cell =
  | { period: number; state: "free"; released: boolean; over: boolean }
  | { period: number; state: "weekly"; slotId: string; label: string; staffName: string | null; over: boolean }
  | {
      period: number;
      state: "booked";
      groupId: string;
      staffName: string;
      note: string | null;
      mine: boolean;
      over: boolean;
    };

/** "Now" on the school's wall clock (Asia/Jerusalem): `YYYY-MM-DD` and `HH:MM`. */
export interface SchoolNow {
  date: string;
  time: string;
}

export interface DayView {
  date: string;
  periods: WeekPeriod[];
  rooms: { id: string; name: string; cells: Cell[] }[];
}

export interface DayFilter {
  periods?: number[];
  freeOnly?: boolean;
  q?: string;
  mine?: boolean;
}

/** Everything one date needs; `slots` are the active year's slots on the date's weekday. */
export interface DayInput {
  date: string;
  week: Week | null;
  rooms: { id: string; name: string; sortOrder: number }[];
  slots: { id: string; roomId: string; period: number; label: string; staffName: string | null }[];
  releasedSlotIds: string[];
  bookings: {
    roomId: string;
    groupId: string;
    period: number;
    staffUserId: string;
    staffName: string;
    note: string | null;
    canceled: boolean;
  }[];
}

function cellFor(input: DayInput, roomId: string, period: WeekPeriod, me: string, now?: SchoolNow): Cell {
  const over = now ? input.date < now.date || (input.date === now.date && now.time >= period.end) : false;
  const slot = input.slots.find((s) => s.roomId === roomId && s.period === period.period);
  const released = slot !== undefined && input.releasedSlotIds.includes(slot.id);
  if (slot && !released) {
    return { period: period.period, state: "weekly", slotId: slot.id, label: slot.label, staffName: slot.staffName, over };
  }
  const booking = input.bookings.find((b) => !b.canceled && b.roomId === roomId && b.period === period.period);
  if (booking) {
    const { groupId, staffName, note } = booking;
    return { period: period.period, state: "booked", groupId, staffName, note, mine: booking.staffUserId === me, over };
  }
  return { period: period.period, state: "free", released, over };
}

/** Lower-cases and drops a word-final ה/ת so a stem matches its forms ("מעבדה" ~ "מעבדת"). */
function searchForm(text: string): string {
  return text
    .toLocaleLowerCase()
    .split(/\s+/)
    .map((word) => (word.length > 3 ? word.replace(/[הת]$/, "") : word))
    .join(" ");
}

const isOpen = (cell: Cell): boolean => cell.state === "free" && !cell.over;

/**
 * The day grid: every active room × the school's periods that date, narrowed by the filter.
 * `freeOnly` keeps rooms free in every shown period (with no periods chosen: free in at least one);
 * a period that is over never counts as free.
 */
export function buildDay(input: DayInput, filter: DayFilter, me: string, now?: SchoolNow): DayView {
  const allPeriods = input.week?.days.find((d) => d.day === dayOfDate(input.date))?.periods ?? [];
  const periods = filter.periods?.length ? allPeriods.filter((p) => filter.periods!.includes(p.period)) : allPeriods;
  const q = filter.q?.trim() ? searchForm(filter.q.trim()) : "";
  const rooms = [...input.rooms]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "he"))
    .filter((room) => !q || searchForm(room.name).includes(q))
    .map((room) => ({ id: room.id, name: room.name, cells: periods.map((p) => cellFor(input, room.id, p, me, now)) }))
    .filter((room) => !filter.mine || room.cells.some((c) => c.state === "booked" && c.mine))
    .filter((room) => {
      if (!filter.freeOnly) return true;
      const free = room.cells.filter(isOpen).length;
      return filter.periods?.length ? free === room.cells.length && free > 0 : free > 0;
    });
  return { date: input.date, periods, rooms };
}
