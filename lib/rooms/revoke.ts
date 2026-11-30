import "server-only";
import { jerusalemDateString } from "@/lib/datetime";
import { getSchoolById } from "@/lib/db/schools";
import { listCategories } from "@/lib/profile/categories";
import { roomPower } from "@/lib/profile/labels";
import { getActiveStaffRole, getStaffOptionIds } from "@/lib/profile/staff-labels";
import { hasService } from "@/lib/services";
import { cancelFutureBookings, countFutureBookings } from "./bookings";

/**
 * When new labels would take away someone's right to book rooms while they still hold future
 * bookings, how many there are (so the admin can decide); null when nothing would be left behind.
 */
export async function bookingsOrphanedBy(schoolId: string, staffUserId: string, newOptionIds: string[]): Promise<number | null> {
  const school = await getSchoolById(schoolId);
  if (!school || !hasService(school, "rooms")) return null;
  const [role, categories, current] = await Promise.all([
    getActiveStaffRole(schoolId, staffUserId),
    listCategories(schoolId),
    getStaffOptionIds(schoolId, staffUserId),
  ]);
  if (!role) return null;
  const before = roomPower(categories, current, role);
  const after = roomPower(categories, newOptionIds, role);
  if (!before || after) return null;
  const count = await countFutureBookings(schoolId, staffUserId, jerusalemDateString(new Date()));
  return count > 0 ? count : null;
}

/** Cancels the bookings left behind once the admin confirmed the label change. */
export function cancelOrphanedBookings(schoolId: string, staffUserId: string, actorStaffId: string): Promise<void> {
  return cancelFutureBookings(schoolId, staffUserId, jerusalemDateString(new Date()), actorStaffId);
}
