import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { cancelBooking } from "@/lib/rooms/bookings";
import { cancelSeries } from "@/lib/rooms/series";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { RoomIdSchema } from "@/lib/validations/rooms";

type RouteContext = { params: Promise<{ groupId: string }> };

/**
 * DELETE — cancel a booking: your own (rooms.book), or anyone's (rooms.manage).
 * `?scope=series` cancels the whole weekly series it belongs to, from today on.
 */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", true);
  if (!guard.ok) return guard.response;
  const id = RoomIdSchema.safeParse((await params).groupId);
  if (!id.success) return notFoundResponse();
  const scope = request.nextUrl.searchParams.get("scope") ?? "one";
  if (scope !== "one" && scope !== "series") return invalidInput();
  const canManage = await hasPermission(guard.user, "rooms.manage");
  const cancel = scope === "series" ? cancelSeries : cancelBooking;
  return withRoomsErrors(async () =>
    (await cancel(guard.user, id.data, canManage)) ? new NextResponse(null, { status: 204 }) : notFoundResponse(),
  );
}
