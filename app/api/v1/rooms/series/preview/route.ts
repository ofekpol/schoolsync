import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { previewSeries } from "@/lib/rooms/series";
import { SeriesPreviewResponseSchema, SeriesPreviewSchema } from "@/lib/validations/rooms";

/** POST { roomId, date, periods, recurrence, seriesId? } — which dates a repeat would book; writes nothing (rooms.book). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", false);
  if (!guard.ok) return guard.response;
  const parsed = SeriesPreviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  const { roomId, seriesId, ...input } = parsed.data;
  const canManage = await hasPermission(guard.user, "rooms.manage");
  return withRoomsErrors(async () => {
    const preview = await previewSeries(guard.user, roomId, input, canManage, seriesId);
    return preview ? NextResponse.json(SeriesPreviewResponseSchema.parse(preview)) : notFoundResponse();
  });
}
