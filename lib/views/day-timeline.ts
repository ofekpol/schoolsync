/** One day's events placed on an hour axis — pure logic, no DB. */

import { jerusalemTimeString } from "@/lib/datetime";
import { eventJerusalemDateRange } from "@/lib/views/date-status";

const DAY_MINUTES = 24 * 60;
/** Shorter events are drawn this tall, so their title stays readable. */
const MIN_BLOCK_MINUTES = 30;

interface DayTimelineEvent {
  id: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
}

export interface TimelineBlock<T> {
  event: T;
  /** Minutes from midnight, as drawn (clipped to the day, at least MIN_BLOCK_MINUTES long). */
  top: number;
  bottom: number;
  /** Overlapping events share the width: this block is `column` of `columns`. */
  column: number;
  columns: number;
}

export interface DayTimeline<T> {
  /** Events covering the whole day; they have no place on the hour axis. */
  allDay: T[];
  /** In start-time order. */
  blocks: TimelineBlock<T>[];
  startHour: number;
  endHour: number;
}

/** `date` is a Jerusalem calendar date, YYYY-MM-DD. */
export function buildDayTimeline<T extends DayTimelineEvent>(
  date: string,
  events: readonly T[],
): DayTimeline<T> {
  const allDay: T[] = [];
  const spans: Pick<TimelineBlock<T>, "event" | "top" | "bottom">[] = [];

  for (const event of events) {
    const range = eventJerusalemDateRange(event);
    if (!range || range.startDate > date || range.endDate < date) continue;
    const start = range.startDate < date ? 0 : minutesOfDay(event.startAt);
    // An event ending at midnight has this date as its last day but reads 00:00.
    const end = range.endDate > date ? DAY_MINUTES : minutesOfDay(event.endAt) || DAY_MINUTES;
    if (event.allDay || (start === 0 && end === DAY_MINUTES)) {
      allDay.push(event);
      continue;
    }
    const top = Math.min(start, DAY_MINUTES - MIN_BLOCK_MINUTES);
    spans.push({ event, top, bottom: Math.max(end, top + MIN_BLOCK_MINUTES) });
  }

  spans.sort(
    (a, b) => a.top - b.top || b.bottom - a.bottom || a.event.id.localeCompare(b.event.id),
  );
  return {
    allDay,
    blocks: assignColumns(spans),
    startHour: spans.length ? Math.floor(spans[0].top / 60) : 0,
    endHour: Math.ceil(Math.max(0, ...spans.map((span) => span.bottom)) / 60),
  };
}

/** Splits sorted spans into runs of overlapping events and gives each run its own columns. */
function assignColumns<T>(
  spans: Pick<TimelineBlock<T>, "event" | "top" | "bottom">[],
): TimelineBlock<T>[] {
  const blocks: TimelineBlock<T>[] = [];
  let run: Omit<TimelineBlock<T>, "columns">[] = [];
  let columnEnds: number[] = [];

  const closeRun = () => {
    blocks.push(...run.map((block) => ({ ...block, columns: columnEnds.length })));
    run = [];
    columnEnds = [];
  };

  for (const span of spans) {
    if (columnEnds.every((end) => end <= span.top)) closeRun();
    const free = columnEnds.findIndex((end) => end <= span.top);
    const column = free === -1 ? columnEnds.length : free;
    columnEnds[column] = span.bottom;
    run.push({ ...span, column });
  }
  closeRun();
  return blocks;
}

function minutesOfDay(instant: Date): number {
  const [hours, minutes] = jerusalemTimeString(instant).split(":").map(Number);
  return hours * 60 + minutes;
}
