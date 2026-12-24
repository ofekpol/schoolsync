import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { editorScopes, eventTypes } from "@/lib/db/schema";
import type { StaffUserRecord } from "@/lib/db/staff";
import { canEditEvents } from "@/lib/events/scope";
import { getPermissions } from "@/lib/permissions";
import type { Service } from "@/lib/services";
import type { ProfileCategory } from "@/lib/validations/profile";

/** What a staff member can do, by screen. A screen they (or their school) don't have is absent. */
export interface ProfileAccess {
  /** `grades` / `types` are empty when the editing is not limited to some. */
  calendar?: { edit: boolean; grades: number[]; types: { labelHe: string; labelEn: string | null }[] };
  rooms?: "book" | "manage";
  staff: boolean;
}

export async function getProfileAccess(user: StaffUserRecord, services: readonly Service[]): Promise<ProfileAccess> {
  const [permissions, scope] = await Promise.all([getPermissions(user), getScope(user)]);
  return {
    ...(services.includes("gantt") && { calendar: { edit: canEditEvents(user), ...scope } }),
    ...(services.includes("rooms") &&
      permissions.has("rooms.book") && { rooms: permissions.has("rooms.manage") ? "manage" : "book" }),
    staff: user.role === "admin",
  };
}

/** The grades and event types an editor is limited to; only editors have any. */
async function getScope(user: StaffUserRecord): Promise<Pick<NonNullable<ProfileAccess["calendar"]>, "grades" | "types">> {
  if (user.role !== "editor" || !user.schoolId) return { grades: [], types: [] };
  return withSchool(user.schoolId, async (tx) => {
    const own = eq(editorScopes.staffUserId, user.id);
    const grades = await tx
      .select({ value: editorScopes.scopeValue })
      .from(editorScopes)
      .where(and(own, eq(editorScopes.scopeKind, "grade")));
    const types = await tx
      .select({ labelHe: eventTypes.labelHe, labelEn: eventTypes.labelEn })
      .from(editorScopes)
      .innerJoin(eventTypes, eq(eventTypes.key, editorScopes.scopeValue))
      .where(and(own, eq(editorScopes.scopeKind, "event_type")))
      .orderBy(asc(eventTypes.sortOrder));
    return { grades: grades.map((row) => Number(row.value)).sort((a, b) => a - b), types };
  });
}

/** What the person must answer first, then what they may, then what an admin set for them. */
const ownRank = (c: ProfileCategory): number => (c.adminAssigned ? 2 : c.required ? 0 : 1);

/** What to show on one's own profile: an admin-assigned category only when something in it is held. */
export function ownCategories(categories: ProfileCategory[], selected: string[]): ProfileCategory[] {
  return categories
    .filter((c) => !c.adminAssigned || c.options.some((option) => selected.includes(option.id)))
    .sort((a, b) => ownRank(a) - ownRank(b));
}
