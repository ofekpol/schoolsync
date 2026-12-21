import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { cancelBooking } from "@/lib/rooms/bookings";
import { cancelSeries } from "@/lib/rooms/series";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { CancelScopeSchema, RoomIdSchema } from "@/lib/validations/rooms";

type RouteContext = { params: Promise<{ groupId: string }> };

/**
 * DELETE — cancel a booking: your own (rooms.book), or anyone's (rooms.manage).
 * For a weekly series, `?scope=following` cancels from this date on and `?scope=series` every upcoming date.
 */
export async function DELETE(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", true);
  if (!guard.ok) return guard.response;
  const id = RoomIdSchema.safeParse((await params).groupId);
  if (!id.success) return notFoundResponse();
  const scope = CancelScopeSchema.safeParse(request.nextUrl.searchParams.get("scope") ?? "one");
  if (!scope.success) return invalidInput();
  const canManage = await hasPermission(guard.user, "rooms.manage");
  return withRoomsErrors(async () => {
    const canceled =
      scope.data === "one"
        ? await cancelBooking(guard.user, id.data, canManage)
        : await cancelSeries(guard.user, id.data, canManage, scope.data);
    return canceled ? new NextResponse(null, { status: 204 }) : notFoundResponse();
  });
}
