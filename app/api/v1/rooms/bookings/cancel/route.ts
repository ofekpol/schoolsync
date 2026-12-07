import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/lib/permissions";
import { cancelBookings } from "@/lib/rooms/bookings";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { invalidInput, requireRoomsPermission } from "@/lib/rooms/guard";
import { BulkCancelResponseSchema, BulkCancelSchema } from "@/lib/validations/rooms";

/**
 * POST { groupIds } — cancel many bookings at once, all or nothing: your own (rooms.book),
 * or anyone's (rooms.manage). Responds with how many were still active.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.book", true);
  if (!guard.ok) return guard.response;
  const parsed = BulkCancelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  const canManage = await hasPermission(guard.user, "rooms.manage");
  return withRoomsErrors(async () => {
    const canceled = await cancelBookings(guard.user, parsed.data.groupIds, canManage);
    return NextResponse.json(BulkCancelResponseSchema.parse({ canceled }));
  });
}
