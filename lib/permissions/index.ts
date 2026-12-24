import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { staffUsers } from "@/lib/db/schema";
import {
  profileCategories,
  profileCategoryOptions,
  staffProfileOptions,
} from "@/lib/db/schema-profile";
import type { StaffUserRecord } from "@/lib/db/staff";
import { PERMISSIONS, type Permission } from "./catalog";

export { type Permission } from "./catalog";

type Tx = Parameters<Parameters<typeof withSchool>[1]>[0];

const NONE: ReadonlySet<Permission> = new Set();

/** Only active options of active, admin-assigned categories grant anything. */
const grantingOption = and(
  eq(profileCategories.adminAssigned, true),
  isNull(profileCategories.archivedAt),
  isNull(profileCategoryOptions.archivedAt),
);

/**
 * A staff member's powers: the union of the permissions on the active options they hold in
 * active, admin-assigned categories. Admins hold all; only active staff hold any.
 * Sits beside `role`; it never widens what roles control.
 */
export async function getPermissions(user: StaffUserRecord): Promise<ReadonlySet<Permission>> {
  if (user.status !== "active" || !user.schoolId) return NONE;
  if (user.role === "admin") return new Set(PERMISSIONS);
  const rows = await withSchool(user.schoolId, (tx) =>
    tx
      .select({ permissions: profileCategoryOptions.permissions })
      .from(staffProfileOptions)
      .innerJoin(staffUsers, eq(staffUsers.id, staffProfileOptions.staffUserId))
      .innerJoin(profileCategoryOptions, eq(profileCategoryOptions.id, staffProfileOptions.optionId))
      .innerJoin(profileCategories, eq(profileCategories.id, profileCategoryOptions.categoryId))
      .where(
        and(
          eq(staffProfileOptions.staffUserId, user.id),
          eq(staffUsers.status, "active"),
          grantingOption,
        ),
      ),
  );
  return withImplied(rows.flatMap((row) => row.permissions));
}

/** Managing rooms includes booking them. */
function withImplied(permissions: Permission[]): ReadonlySet<Permission> {
  return new Set(permissions.includes("rooms.manage") ? [...permissions, "rooms.book" as const] : permissions);
}

/** `getPermissions` for every active staff member of the school in `tx`. */
export async function loadStaffPermissions(tx: Tx): Promise<Map<string, ReadonlySet<Permission>>> {
  const staff = await tx
    .select({ id: staffUsers.id, role: staffUsers.role })
    .from(staffUsers)
    .where(eq(staffUsers.status, "active"));
  const rows = await tx
    .select({ staffUserId: staffProfileOptions.staffUserId, permissions: profileCategoryOptions.permissions })
    .from(staffProfileOptions)
    .innerJoin(profileCategoryOptions, eq(profileCategoryOptions.id, staffProfileOptions.optionId))
    .innerJoin(profileCategories, eq(profileCategories.id, profileCategoryOptions.categoryId))
    .where(grantingOption);
  const byStaff = new Map<string, Permission[]>();
  for (const row of rows) byStaff.set(row.staffUserId, [...(byStaff.get(row.staffUserId) ?? []), ...row.permissions]);
  return new Map(
    staff.map(({ id, role }) => [id, role === "admin" ? new Set(PERMISSIONS) : withImplied(byStaff.get(id) ?? [])]),
  );
}

export async function hasPermission(user: StaffUserRecord | null, permission: Permission): Promise<boolean> {
  if (!user) return false;
  return (await getPermissions(user)).has(permission);
}
