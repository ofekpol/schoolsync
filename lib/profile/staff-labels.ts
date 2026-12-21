import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { auditLog, staffUsers } from "@/lib/db/schema";
import { withRoomAccessCheck } from "@/lib/rooms/access-loss";
import {
  profileCategories,
  profileCategoryOptions,
  staffProfileOptions,
} from "@/lib/db/schema-profile";

type Tx = Parameters<Parameters<typeof withSchool>[1]>[0];

/** A selection the user has to fix (400 at the API). */
export class ProfileValidationError extends Error {
  constructor(
    readonly code: "unknown_option" | "too_many" | "required_missing" | "admin_assigned",
  ) {
    super(code);
    this.name = "ProfileValidationError";
  }
}

const activeOption = and(
  isNull(profileCategoryOptions.archivedAt),
  isNull(profileCategories.archivedAt),
);

interface ActiveOption {
  id: string;
  categoryId: string;
  multiSelect: boolean;
  required: boolean;
  adminAssigned: boolean;
}

/** Who is saving: the staff member themself, or an admin of their school. */
export type LabelsSavedBy =
  | { kind: "self" }
  /** `actorAuthId`: the platform admin behind a support row (lib/auth/session.ts). `confirmed`: see withRoomAccessCheck. */
  | { kind: "admin"; actorStaffId: string; actorAuthId?: string; confirmed?: boolean };

/** Every active option of every active category of the school in `tx`. */
function loadActiveOptions(tx: Tx): Promise<ActiveOption[]> {
  return tx
    .select({
      id: profileCategoryOptions.id,
      categoryId: profileCategories.id,
      multiSelect: profileCategories.multiSelect,
      required: profileCategories.required,
      adminAssigned: profileCategories.adminAssigned,
    })
    .from(profileCategoryOptions)
    .innerJoin(profileCategories, eq(profileCategoryOptions.categoryId, profileCategories.id))
    .where(activeOption);
}

/**
 * Throws ProfileValidationError unless `optionIds` is a valid selection for the school.
 * An admin does not owe the person's own required answers: those stay for the person to give.
 */
function validateSelection(options: ActiveOption[], optionIds: string[], by: LabelsSavedBy): void {
  const byId = new Map(options.map((option) => [option.id, option]));
  const perCategory = new Map<string, number>();
  for (const id of optionIds) {
    const option = byId.get(id);
    if (!option) throw new ProfileValidationError("unknown_option");
    perCategory.set(option.categoryId, (perCategory.get(option.categoryId) ?? 0) + 1);
  }
  // A category with no active options cannot be required of anyone.
  for (const option of options) {
    const picked = perCategory.get(option.categoryId) ?? 0;
    if (!option.multiSelect && picked > 1) throw new ProfileValidationError("too_many");
    const owed = option.required && (by.kind === "self" || option.adminAssigned);
    if (owed && picked === 0) throw new ProfileValidationError("required_missing");
  }
}

/** The staff member's labels: active options of active categories only. */
export function getStaffOptionIds(schoolId: string, staffUserId: string): Promise<string[]> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({ optionId: staffProfileOptions.optionId })
      .from(staffProfileOptions)
      .innerJoin(profileCategoryOptions, eq(staffProfileOptions.optionId, profileCategoryOptions.id))
      .innerJoin(profileCategories, eq(profileCategoryOptions.categoryId, profileCategories.id))
      .where(and(eq(staffProfileOptions.staffUserId, staffUserId), activeOption));
    return rows.map((row) => row.optionId);
  });
}

/** The options this save may touch. Self saves never see admin-assigned categories. */
function editableOptions(options: ActiveOption[], wanted: string[], by: LabelsSavedBy): ActiveOption[] {
  if (by.kind === "admin") return options;
  const adminAssigned = new Set(options.filter((o) => o.adminAssigned).map((o) => o.id));
  if (wanted.some((id) => adminAssigned.has(id))) throw new ProfileValidationError("admin_assigned");
  return options.filter((o) => !o.adminAssigned);
}

/**
 * Replaces the staff member's active labels. A self save marks the profile complete and leaves
 * admin-assigned labels as the admin set them; an admin save does neither, and is audited.
 * Rows pointing at archived options are left alone (history).
 */
export function setStaffOptions(
  schoolId: string,
  staffUserId: string,
  optionIds: string[],
  by: LabelsSavedBy,
): Promise<void> {
  const wanted = [...new Set(optionIds)];
  const save = async (tx: Tx): Promise<void> => {
    const options = editableOptions(await loadActiveOptions(tx), wanted, by);
    validateSelection(options, wanted, by);
    const editableIds = options.map((option) => option.id);
    if (editableIds.length > 0) {
      await tx
        .delete(staffProfileOptions)
        .where(
          and(
            eq(staffProfileOptions.staffUserId, staffUserId),
            inArray(staffProfileOptions.optionId, editableIds),
          ),
        );
    }
    if (wanted.length > 0) {
      await tx
        .insert(staffProfileOptions)
        .values(wanted.map((optionId) => ({ staffUserId, optionId, schoolId })));
    }
    if (by.kind === "self") {
      await tx
        .update(staffUsers)
        .set({ profileCompletedAt: new Date() })
        .where(eq(staffUsers.id, staffUserId));
    } else {
      await tx.insert(auditLog).values({
        schoolId,
        actorStaffId: by.actorStaffId,
        action: "staff.labels_set",
        targetTable: "staff_users",
        targetId: staffUserId,
        payload: by.actorAuthId ? { optionIds: wanted, actorAuthId: by.actorAuthId } : { optionIds: wanted },
      });
    }
  };
  // A self save cannot touch the admin-assigned labels, the only ones that carry permissions.
  if (by.kind === "self") return withSchool(schoolId, save);
  return withRoomAccessCheck(schoolId, by.confirmed ? by.actorStaffId : undefined, save);
}

/** staffUserId -> active option ids, for the school's active staff only. */
export function listStaffLabels(schoolId: string): Promise<Record<string, string[]>> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({ staffUserId: staffProfileOptions.staffUserId, optionId: staffProfileOptions.optionId })
      .from(staffProfileOptions)
      .innerJoin(staffUsers, eq(staffProfileOptions.staffUserId, staffUsers.id))
      .innerJoin(profileCategoryOptions, eq(staffProfileOptions.optionId, profileCategoryOptions.id))
      .innerJoin(profileCategories, eq(profileCategoryOptions.categoryId, profileCategories.id))
      .where(and(eq(staffUsers.status, "active"), activeOption));
    const labels: Record<string, string[]> = {};
    for (const row of rows) (labels[row.staffUserId] ??= []).push(row.optionId);
    return labels;
  });
}

/** True when the staff user is active in this school (RLS hides every other school's). */
export function isActiveStaffOfSchool(schoolId: string, staffUserId: string): Promise<boolean> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({ id: staffUsers.id })
      .from(staffUsers)
      // Support rows (migration 0031) are never relabelled by the school.
      .where(and(eq(staffUsers.id, staffUserId), eq(staffUsers.status, "active"), eq(staffUsers.isPlatformSupport, false)))
      .limit(1);
    return rows.length > 0;
  });
}
