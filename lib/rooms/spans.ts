import type { Cell } from "./day";

/** Neighbouring cells in one room's row that read as one block: a booking or a fixed weekly use. */
export interface CellSpan {
  key: string;
  first: number;
  last: number;
  cells: Cell[];
}

/** Same booking group, or the same weekly label and person; ended and current periods never mix. */
function joins(a: Cell, b: Cell): boolean {
  if (b.period !== a.period + 1 || a.over !== b.over) return false;
  if (a.state === "booked" && b.state === "booked") return a.groupId === b.groupId;
  if (a.state === "weekly" && b.state === "weekly") return a.label === b.label && a.staffName === b.staffName;
  return false;
}

/** A row's cells grouped into spans, in order. Free cells always stand alone. Client-safe. */
export function cellSpans(cells: Cell[]): CellSpan[] {
  const spans: CellSpan[] = [];
  for (const cell of cells) {
    const last = spans.at(-1);
    if (last && joins(last.cells.at(-1)!, cell)) {
      last.cells.push(cell);
      last.last = cell.period;
    } else {
      spans.push({ key: `p${cell.period}`, first: cell.period, last: cell.period, cells: [cell] });
    }
  }
  return spans;
}

/**
 * The period running at `time` ("HH:MM") on a date that is today, else null.
 * Between two periods, the next one counts as current, so the marker never disappears mid-break.
 */
export function currentPeriod(periods: { period: number; start: string; end: string }[], time: string): number | null {
  const next = periods.find((p) => time < p.end);
  return next && (time >= next.start || periods[0] !== next) ? next.period : null;
}
