import { NextRequest, NextResponse } from "next/server";
import { jerusalemDateString } from "@/lib/datetime";
import { bookRoom, listMyBookings } from "@/lib/rooms/bookings";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { bookSeries } from "@/lib/rooms/series";
import { BookingInputSchema, BookSeriesResponseSchema, DateSchema, MyBookingsResponseSchema } from "@/lib/validations/rooms";

/** GET ?mine=1&from=YYYY-MM-DD — the caller's upcoming bookings (rooms.book). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", false);
  if (!guard.ok) return guard.response;
  const params = request.nextUrl.searchParams;
  const from = DateSchema.safeParse(params.get("from") ?? jerusalemDateString(new Date()));
  if (params.get("mine") !== "1" || !from.success) return invalidInput();
  const bookings = await listMyBookings(guard.user, from.data);
  return NextResponse.json(MyBookingsResponseSchema.parse({ bookings }));
}

/**
 * POST { roomId, date, periods, note?, recurrence? } — book consecutive free periods (rooms.book).
 * With `recurrence`, books every free date of the weekly rule and reports the skipped ones.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", true);
  if (!guard.ok) return guard.response;
  const parsed = BookingInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  const { recurrence, ...single } = parsed.data;
  if (recurrence) {
    return withRoomsErrors(async () => {
      const series = await bookSeries(guard.user, single.roomId, { ...single, recurrence });
      return series ? NextResponse.json(BookSeriesResponseSchema.parse(series), { status: 201 }) : notFoundResponse();
    });
  }
  return withRoomsErrors(async () => {
    const booked = await bookRoom(guard.user, single);
    return booked ? NextResponse.json(booked, { status: 201 }) : notFoundResponse();
  });
}
