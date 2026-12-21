import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { editorScopes } from "@/lib/db/schema";
import { getProfileAccess, ownCategories } from "@/lib/profile/access";
import type { ProfileCategory } from "@/lib/validations/profile";
import { RoomsFixture } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA } from "./setup";

vi.mock("server-only", () => ({}));

const fx = new RoomsFixture(testSchoolA);
const BOTH = ["gantt", "rooms"] as const;

describe.skipIf(skipIfNoTestDb)("getProfileAccess", () => {
  beforeEach(async () => {
    if (!shouldSkip()) await fx.cleanup();
  });
  afterAll(async () => {
    if (!shouldSkip()) await fx.cleanup();
  });

  it("lists an editor's own limits, by name, and no rooms without the permission", async () => {
    const editor = await fx.staff("editor");
    const other = await fx.staff("editor");
    await testDb!.insert(editorScopes).values([
      { staffUserId: editor.id, scopeKind: "grade", scopeValue: "11", schoolId: testSchoolA },
      { staffUserId: editor.id, scopeKind: "grade", scopeValue: "9", schoolId: testSchoolA },
      { staffUserId: editor.id, scopeKind: "event_type", scopeValue: "trip", schoolId: testSchoolA },
      { staffUserId: other.id, scopeKind: "grade", scopeValue: "7", schoolId: testSchoolA },
    ]);
    const access = await getProfileAccess(editor, BOTH);
    expect(access).toEqual({ calendar: { edit: true, grades: [9, 11], types: [{ labelHe: "טיול", labelEn: "Trip" }] }, staff: false });
  });

  it("gives rooms by permission, and only while the school has the service", async () => {
    const booker = await fx.staff("viewer", ["rooms.book"]);
    expect(await getProfileAccess(booker, BOTH)).toEqual({ calendar: { edit: false, grades: [], types: [] }, rooms: "book", staff: false });
    expect(await getProfileAccess(booker, ["gantt"])).not.toHaveProperty("rooms");
    expect(await getProfileAccess(await fx.staff("admin"), ["rooms"])).toEqual({ rooms: "manage", staff: true });
  });
});

const category = (id: string, adminAssigned: boolean, required: boolean): ProfileCategory => ({
  id, name: id, multiSelect: false, required, adminAssigned, sortOrder: 0,
  options: [{ id: `${id}-option`, label: id, sortOrder: 0, permissions: [] }],
});

describe("ownCategories", () => {
  it("puts what the person must answer first and what an admin set last, keeping the school's order within each", () => {
    const all = [
      category("role", true, true), category("hobby", false, false), category("grade", false, true),
      category("team", true, false), category("subject", false, true),
    ];
    expect(ownCategories(all, ["role-option"]).map((c) => c.id)).toEqual(["grade", "subject", "hobby", "role"]);
  });
});
