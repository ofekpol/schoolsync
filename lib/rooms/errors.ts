import { NextResponse } from "next/server";

const STATUS = {
  duplicate_name: 409,
  room_in_use: 409,
  period_in_use: 409,
  slot_taken: 409,
  slot_has_bookings: 409,
  release_booked: 409,
  not_in_week: 400,
  invalid_staff: 400,
  period_over: 422,
  out_of_range: 422,
  no_active_year: 422,
  no_week: 422,
  not_yours: 403,
  no_permission: 403,
  start_not_in_days: 400,
  no_occurrences: 400,
  nothing_free: 409,
} as const;

export type RoomsErrorCode = keyof typeof STATUS;

/** What stops a change: weekly use or bookings, so the page can name them. */
export interface PeriodBlocker {
  day: number;
  period: number;
  roomId: string;
  room: string;
  label?: string;
  date?: string;
}
/** An upcoming booking a new fixed weekly use would cover: the whole booking, not only the shared period. */
export interface SlotConflict {
  groupId: string;
  date: string;
  first: number;
  last: number;
  name: string;
}
export type RoomsErrorDetails =
  | { conflicts: SlotConflict[] }
  /** Undoing a release on a date somebody booked. */
  | { booker: string }
  /** `more`: how many are left out of the lists. */
  | { blockers: PeriodBlocker[]; more: number }
  | {
      more: number;
      weekly: { day: number; period: number; label: string }[];
      bookings: { date: string; first: number; last: number; name: string }[];
    };

/** A rule the rooms domain refused; routes map it to `{ error: code, details? }` with its status. */
export class RoomsError extends Error {
  constructor(
    readonly code: RoomsErrorCode,
    readonly details?: RoomsErrorDetails,
  ) {
    super(code);
    this.name = "RoomsError";
  }
}

function roomsErrorResponse(error: unknown): NextResponse | null {
  if (!(error instanceof RoomsError)) return null;
  const body = error.details ? { error: error.code, details: error.details } : { error: error.code };
  return NextResponse.json(body, { status: STATUS[error.code] });
}

/** Runs a route body, turning a RoomsError into its response; anything else is rethrown. */
export async function withRoomsErrors(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (e) {
    const response = roomsErrorResponse(e);
    if (response) return response;
    throw e;
  }
}

/** True for a Postgres unique violation (Drizzle may wrap it in `cause`). */
export function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error, depth = 0; current && depth < 4; depth++) {
    if ((current as { code?: string }).code === "23505") return true;
    current = current instanceof Error ? current.cause : undefined;
  }
  return false;
}
