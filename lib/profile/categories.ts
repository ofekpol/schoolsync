import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { auditLog, staffUsers } from "@/lib/db/schema";
import {
  profileCategories,
  profileCategoryOptions,
  staffProfileOptions,
} from "@/lib/db/schema-profile";
import { withRoomAccessCheck, type ConfirmedBy } from "@/lib/rooms/access-loss";
import {
  MAX_CATEGORIES,
  type ArchivedCategory,
  type CategoryInput,
  type ProfileCategory,
  type ProfileOption,
} from "@/lib/validations/profile";

type Tx = Parameters<Parameters<typeof withSchool>[1]>[0];

/** A category write the caller can explain to the user (409 / 422 at the API). */
export class CategoryError extends Error {
  constructor(readonly code: "duplicate_name" | "limit_reached" | "permissions_need_admin_assigned") {
    super(code);
    this.name = "CategoryError";
  }
}

const NAME_INDEX = "profile_categories_school_name_active_key";

/** True for Postgres' unique violation on the active-name index (drizzle may wrap it in `cause`). */
export function isNameClash(error: unknown): boolean {
  for (let current = error; current instanceof Object; current = (current as { cause?: unknown }).cause) {
    const pg = current as { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === NAME_INDEX) return true;
  }
  return false;
}

/** Turns a concurrent save that slipped past assertNameFree into the same 409. */
function nameClashAsCategoryError(error: unknown): never {
  if (isNameClash(error)) throw new CategoryError("duplicate_name");
  throw error;
}

const activeCategory = isNull(profileCategories.archivedAt);
const activeOption = isNull(profileCategoryOptions.archivedAt);

async function loadOptions(tx: Tx, categoryIds: string[]): Promise<Map<string, ProfileOption[]>> {
  const byCategory = new Map<string, ProfileOption[]>();
  if (categoryIds.length === 0) return byCategory;
  const rows = await tx
    .select()
    .from(profileCategoryOptions)
    .where(and(inArray(profileCategoryOptions.categoryId, categoryIds), activeOption))
    .orderBy(asc(profileCategoryOptions.sortOrder), asc(profileCategoryOptions.label));
  for (const row of rows) {
    const list = byCategory.get(row.categoryId) ?? [];
    list.push({ id: row.id, label: row.label, sortOrder: row.sortOrder, permissions: row.permissions });
    byCategory.set(row.categoryId, list);
  }
  return byCategory;
}

async function loadCategories(tx: Tx, id?: string): Promise<ProfileCategory[]> {
  const rows = await tx
    .select()
    .from(profileCategories)
    .where(id ? and(activeCategory, eq(profileCategories.id, id)) : activeCategory)
    .orderBy(asc(profileCategories.sortOrder), asc(profileCategories.createdAt));
  const options = await loadOptions(tx, rows.map((row) => row.id));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    multiSelect: row.multiSelect,
    required: row.required,
    adminAssigned: row.adminAssigned,
    sortOrder: row.sortOrder,
    options: options.get(row.id) ?? [],
  }));
}

async function assertNameFree(tx: Tx, name: string, exceptId?: string): Promise<void> {
  const clash = await tx
    .select({ id: profileCategories.id })
    .from(profileCategories)
    .where(
      and(
        activeCategory,
        eq(profileCategories.name, name),
        exceptId ? ne(profileCategories.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (clash.length > 0) throw new CategoryError("duplicate_name");
}

/** Permissions only ride on admin-assigned categories (the API's Zod refine says the same). */
function assertPermissionsAllowed(input: CategoryInput): void {
  if (input.adminAssigned) return;
  if (input.options.some((o) => (o.permissions ?? []).length > 0)) {
    throw new CategoryError("permissions_need_admin_assigned");
  }
}

/** A school's active categories with their active options, in display order. */
export function listCategories(schoolId: string): Promise<ProfileCategory[]> {
  return withSchool(schoolId, (tx) => loadCategories(tx));
}

/**
 * How many active categories the school has. `selfServiceOnly` leaves out admin-assigned ones:
 * those are the categories staff fill in themselves (0 = the profile step is off).
 */
export function countCategories(schoolId: string, { selfServiceOnly = false } = {}): Promise<number> {
  return withSchool(schoolId, async (tx) => {
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(profileCategories)
      .where(selfServiceOnly ? and(activeCategory, eq(profileCategories.adminAssigned, false)) : activeCategory);
    return row.count;
  });
}

/** The display order for one more active category (last); throws at the limit or when `name` is taken. */
async function claimPlace(tx: Tx, name: string): Promise<number> {
  const existing = await tx
    .select({ sortOrder: profileCategories.sortOrder })
    .from(profileCategories)
    .where(activeCategory);
  if (existing.length >= MAX_CATEGORIES) throw new CategoryError("limit_reached");
  await assertNameFree(tx, name);
  return existing.reduce((max, row) => Math.max(max, row.sortOrder), 0) + 1;
}

/** Adds a category at the end of the school's display order. */
export function createCategory(schoolId: string, input: CategoryInput): Promise<ProfileCategory> {
  return withSchool(schoolId, async (tx) => {
    assertPermissionsAllowed(input);
    const sortOrder = await claimPlace(tx, input.name);
    const [row] = await tx
      .insert(profileCategories)
      .values({
        schoolId,
        name: input.name,
        multiSelect: input.multiSelect,
        required: input.required,
        adminAssigned: input.adminAssigned ?? false,
        sortOrder,
      })
      .returning({ id: profileCategories.id });
    if (input.options.length > 0) {
      await tx.insert(profileCategoryOptions).values(
        input.options.map((option, index) => ({
          schoolId,
          categoryId: row.id,
          label: option.label,
          sortOrder: index,
          permissions: option.permissions ?? [],
        })),
      );
    }
    return (await loadCategories(tx, row.id))[0];
  }).catch(nameClashAsCategoryError);
}

/**
 * Options sent with a known id are updated, the rest are created, and active
 * options that were not sent are archived (staff rows pointing at them stay).
 */
async function syncOptions(
  tx: Tx,
  schoolId: string,
  categoryId: string,
  options: CategoryInput["options"],
): Promise<void> {
  const current = await tx
    .select({ id: profileCategoryOptions.id, label: profileCategoryOptions.label })
    .from(profileCategoryOptions)
    .where(and(eq(profileCategoryOptions.categoryId, categoryId), activeOption));
  const currentLabels = new Map(current.map((row) => [row.id, row.label]));
  const keptIds = new Set(options.flatMap((o) => (o.id && currentLabels.has(o.id) ? [o.id] : [])));
  const dropped = current.filter((row) => !keptIds.has(row.id)).map((row) => row.id);
  if (dropped.length > 0) {
    await tx
      .update(profileCategoryOptions)
      .set({ archivedAt: new Date() })
      .where(inArray(profileCategoryOptions.id, dropped));
  }
  // Park renamed options on their id first, so swapping two labels cannot
  // trip the (category_id, label) unique index midway.
  const renamed = options.filter((o) => o.id && keptIds.has(o.id) && currentLabels.get(o.id) !== o.label);
  for (const option of renamed) {
    await tx
      .update(profileCategoryOptions)
      .set({ label: option.id! })
      .where(eq(profileCategoryOptions.id, option.id!));
  }
  for (const [index, option] of options.entries()) {
    if (option.id && keptIds.has(option.id)) {
      await tx
        .update(profileCategoryOptions)
        .set({ label: option.label, sortOrder: index, permissions: option.permissions ?? [] })
        .where(eq(profileCategoryOptions.id, option.id));
    } else {
      await tx
        .insert(profileCategoryOptions)
        .values({
          schoolId,
          categoryId,
          label: option.label,
          sortOrder: index,
          permissions: option.permissions ?? [],
        });
    }
  }
}

/**
 * A category becoming admin-assigned forgets what staff picked themselves while it was free,
 * so no self-chosen label can carry a permission. The admin assigns it afresh.
 */
async function dropSelfPickedLabels(tx: Tx, categoryId: string): Promise<void> {
  const options = tx
    .select({ id: profileCategoryOptions.id })
    .from(profileCategoryOptions)
    .where(eq(profileCategoryOptions.categoryId, categoryId));
  await tx.delete(staffProfileOptions).where(inArray(staffProfileOptions.optionId, options));
}

/**
 * Replaces a category's fields and options. Null when it is not this school's active category.
 * `confirmedBy`: see withRoomAccessCheck.
 */
export function replaceCategory(
  schoolId: string,
  id: string,
  input: CategoryInput,
  confirmedBy?: ConfirmedBy,
): Promise<ProfileCategory | null> {
  return withRoomAccessCheck(schoolId, confirmedBy, async (tx) => {
    const [found] = await tx
      .select({ id: profileCategories.id, adminAssigned: profileCategories.adminAssigned })
      .from(profileCategories)
      .where(and(eq(profileCategories.id, id), activeCategory));
    if (!found) return null;
    assertPermissionsAllowed(input);
    await assertNameFree(tx, input.name, id);
    if (input.adminAssigned && !found.adminAssigned) await dropSelfPickedLabels(tx, id);
    await tx
      .update(profileCategories)
      .set({
        name: input.name,
        multiSelect: input.multiSelect,
        required: input.required,
        adminAssigned: input.adminAssigned ?? false,
      })
      .where(eq(profileCategories.id, id));
    await syncOptions(tx, schoolId, id, input.options);
    return (await loadCategories(tx, id))[0];
  }).catch(nameClashAsCategoryError);
}

/**
 * Archives a category (never deletes). False when it is not this school's active category.
 * `confirmedBy`: see withRoomAccessCheck.
 */
export function archiveCategory(schoolId: string, id: string, confirmedBy?: ConfirmedBy): Promise<boolean> {
  return withRoomAccessCheck(schoolId, confirmedBy, async (tx) => {
    const rows = await tx
      .update(profileCategories)
      .set({ archivedAt: new Date() })
      .where(and(eq(profileCategories.id, id), activeCategory))
      .returning({ id: profileCategories.id });
    return rows.length > 0;
  });
}

/** categoryId -> active staff holding one of its active options: whoever gets labels back on restore. */
async function loadHolders(tx: Tx, categoryIds: string[]): Promise<Map<string, string[]>> {
  if (categoryIds.length === 0) return new Map();
  const rows = await tx
    .selectDistinct({ categoryId: profileCategoryOptions.categoryId, staffUserId: staffProfileOptions.staffUserId })
    .from(staffProfileOptions)
    .innerJoin(profileCategoryOptions, eq(profileCategoryOptions.id, staffProfileOptions.optionId))
    .innerJoin(staffUsers, eq(staffUsers.id, staffProfileOptions.staffUserId))
    .where(and(inArray(profileCategoryOptions.categoryId, categoryIds), activeOption, eq(staffUsers.status, "active")));
  return new Map(
    categoryIds.map((id) => [id, rows.filter((row) => row.categoryId === id).map((row) => row.staffUserId)]),
  );
}

/** The school's archived categories, latest first, with how many staff a restore gives labels back to. */
export function listArchivedCategories(schoolId: string): Promise<ArchivedCategory[]> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({ id: profileCategories.id, name: profileCategories.name })
      .from(profileCategories)
      .where(isNotNull(profileCategories.archivedAt))
      .orderBy(desc(profileCategories.archivedAt));
    const ids = rows.map((row) => row.id);
    const options = await loadOptions(tx, ids);
    const holders = await loadHolders(tx, ids);
    return rows.map((row) => ({
      ...row,
      options: options.get(row.id) ?? [],
      holderCount: holders.get(row.id)?.length ?? 0,
    }));
  });
}

/**
 * Brings an archived category back, last in the order, together with the labels (and so the permissions)
 * staff held in it. Bookings canceled meanwhile stay canceled. Null when it is not archived in this school.
 */
export function restoreCategory(
  schoolId: string,
  id: string,
  by: { actorStaffId: string; actorAuthId?: string },
): Promise<ProfileCategory | null> {
  return withSchool(schoolId, async (tx) => {
    const [found] = await tx
      .select({ name: profileCategories.name })
      .from(profileCategories)
      .where(and(eq(profileCategories.id, id), isNotNull(profileCategories.archivedAt)))
      .for("update");
    if (!found) return null;
    const sortOrder = await claimPlace(tx, found.name);
    await tx.update(profileCategories).set({ archivedAt: null, sortOrder }).where(eq(profileCategories.id, id));
    const holderIds = (await loadHolders(tx, [id])).get(id) ?? [];
    await tx.insert(auditLog).values({
      schoolId,
      actorStaffId: by.actorStaffId,
      action: "profile_category.restored",
      targetTable: "profile_categories",
      targetId: id,
      payload: { name: found.name, holderIds, ...(by.actorAuthId ? { actorAuthId: by.actorAuthId } : {}) },
    });
    return (await loadCategories(tx, id))[0];
  }).catch(nameClashAsCategoryError);
}

/** Sets the display order to `ids` (first = 1). Ids that are not this school's are ignored. */
export function reorderCategories(schoolId: string, ids: string[]): Promise<void> {
  return withSchool(schoolId, async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx
        .update(profileCategories)
        .set({ sortOrder: index + 1 })
        .where(eq(profileCategories.id, id));
    }
  });
}
