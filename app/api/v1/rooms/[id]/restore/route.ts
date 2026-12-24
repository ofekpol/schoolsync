import { NextRequest, NextResponse } from "next/server";
import { withRoomsErrors } from "@/lib/rooms/errors";
import { notFoundResponse, requireRoomsPermission } from "@/lib/rooms/guard";
import { restoreRoom } from "@/lib/rooms/rooms";
import { RoomIdSchema, RoomSchema } from "@/lib/validations/rooms";

type RouteContext = { params: Promise<{ id: string }> };

/** POST — bring an archived room back (rooms.manage). 409 `duplicate_name` while an active room has its name. */
export async function POST(_request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const guard = await requireRoomsPermission("rooms.manage", true);
  if (!guard.ok) return guard.response;
  const id = RoomIdSchema.safeParse((await params).id);
  if (!id.success) return notFoundResponse();
  return withRoomsErrors(async () => {
    const room = await restoreRoom(guard.user.schoolId, id.data);
    return room ? NextResponse.json(RoomSchema.parse(room)) : notFoundResponse();
  });
}
