import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { getSeries, updateSeries } from "@/lib/rooms/series";
import { BookSeriesResponseSchema, RoomIdSchema, SeriesRuleSchema, SeriesUpdateSchema } from "@/lib/validations/rooms";

type RouteContext = { params: Promise<{ seriesId: string }> };

/** GET — a live series' rule, to pre-fill the edit form (rooms.book). */
export async function GET(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", false);
  if (!guard.ok) return guard.response;
  const id = RoomIdSchema.safeParse((await params).seriesId);
  if (!id.success) return notFoundResponse();
  const series = await getSeries(guard.user, id.data);
  return series ? NextResponse.json(SeriesRuleSchema.parse(series)) : notFoundResponse();
}

/** PUT { date, periods, note?, recurrence } — rebook the series by a new rule: its owner, or a room manager. */
export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", true);
  if (!guard.ok) return guard.response;
  const id = RoomIdSchema.safeParse((await params).seriesId);
  if (!id.success) return notFoundResponse();
  const parsed = SeriesUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  const canManage = await hasPermission(guard.user, "rooms.manage");
  return withRoomsErrors(async () => {
    const result = await updateSeries(guard.user, id.data, parsed.data, canManage);
    return result ? NextResponse.json(BookSeriesResponseSchema.parse(result)) : notFoundResponse();
  });
}
