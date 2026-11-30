import "server-only";
import { isDemoUser } from "@/lib/auth/demo-guard";
import type { StaffUserRecord } from "@/lib/db/staff";
import { countCategories } from "@/lib/profile/categories";

/**
 * True when a signed-in staff member should be sent to /profile first: their
 * school has at least one category they fill in themselves (admin-assigned ones
 * are not theirs to fill) and they have never saved a profile. Admins are never stopped.
 * Adding a category later does not send anyone back; the staff table shows
 * who is missing a required label instead.
 */
export async function needsProfile(user: StaffUserRecord): Promise<boolean> {
  // Admins manage the categories: gating them would lock them out of the very screen that changed it.
  if (!user.schoolId || isDemoUser(user) || user.role === "admin") return false;
  // `undefined` (a record built without the column) is not "never completed".
  if (user.profileCompletedAt !== null) return false;
  return (await countCategories(user.schoolId, { selfServiceOnly: true })) > 0;
}
