import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isActiveStaffOfSchool } from "@/lib/profile/staff-labels";
import { invalidInput, requireCategoryAdmin, saveStaffOptions } from "@/lib/profile/api-guard";
import { bookingsOrphanedBy, cancelOrphanedBookings } from "@/lib/rooms/revoke";
import { StaffOptionsSchema } from "@/lib/validations/profile";

type RouteContext = { params: Promise<{ id: string }> };

const AdminLabelsSchema = StaffOptionsSchema.extend({ cancelFutureBookings: z.boolean().optional() });

/**
 * PUT { optionIds, cancelFutureBookings? } — an admin replaces the labels of a staff member of their
 * school. If that takes away their right to book rooms while they hold future bookings, answers
 * 409 `future_bookings` with the count, unless `cancelFutureBookings` confirms cancelling them.
 */
export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const { user, response } = await requireCategoryAdmin(true);
  if (response) return response;
  const id = z.string().uuid().safeParse((await params).id);
  const parsed = AdminLabelsSchema.safeParse(await request.json().catch(() => null));
  if (!id.success) return invalidInput();
  if (!parsed.success) return invalidInput(parsed.error.flatten());
  if (!(await isActiveStaffOfSchool(user.schoolId, id.data))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const orphaned = await bookingsOrphanedBy(user.schoolId, id.data, parsed.data.optionIds);
  if (orphaned && !parsed.data.cancelFutureBookings) {
    return NextResponse.json({ error: "future_bookings", count: orphaned }, { status: 409 });
  }
  const saved = await saveStaffOptions(user.schoolId, id.data, parsed.data.optionIds, {
    kind: "admin",
    actorStaffId: user.id,
    actorAuthId: user.actingAuthUserId,
  });
  if (orphaned && saved.status === 204) await cancelOrphanedBookings(user.schoolId, id.data, user.id);
  return saved;
}
