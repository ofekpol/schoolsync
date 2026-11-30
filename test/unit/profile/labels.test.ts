import { describe, expect, it } from "vitest";
import { labelNames, matchesLabelFilter, missesRequired, roomPower } from "@/lib/profile/labels";
import type { ProfileCategory } from "@/lib/validations/profile";

const GRADE: ProfileCategory = {
  id: "c1", name: "שכבה", multiSelect: false, required: true, adminAssigned: false, sortOrder: 1,
  options: [{ id: "g7", label: "ז", sortOrder: 0, permissions: [] }, { id: "g8", label: "ח", sortOrder: 1, permissions: [] }],
};
const SUBJECT: ProfileCategory = {
  id: "c2", name: "מקצוע", multiSelect: true, required: false, adminAssigned: false, sortOrder: 2,
  options: [{ id: "math", label: "מתמטיקה", sortOrder: 0, permissions: [] }, { id: "eng", label: "אנגלית", sortOrder: 1, permissions: [] }],
};
const EMPTY_REQUIRED: ProfileCategory = { ...GRADE, id: "c3", name: "תפקיד", options: [] };
const ALL = [GRADE, SUBJECT, EMPTY_REQUIRED];

describe("profile label helpers", () => {
  it("names a staff member's labels in category and option order", () => {
    expect(labelNames(ALL, ["eng", "g8", "math", "gone"])).toEqual(["ח", "מתמטיקה", "אנגלית"]);
  });

  it("flags a missing required category, ignoring required categories with no options", () => {
    expect(missesRequired(ALL, ["math"])).toBe(true);
    expect(missesRequired(ALL, ["g7"])).toBe(false);
    expect(missesRequired([SUBJECT], [])).toBe(false);
  });

  it("filters by one option, by a missing required label, or not at all", () => {
    expect(matchesLabelFilter("all", ALL, [])).toBe(true);
    expect(matchesLabelFilter("math", ALL, ["math", "g7"])).toBe(true);
    expect(matchesLabelFilter("math", ALL, ["eng"])).toBe(false);
    expect(matchesLabelFilter("missing", ALL, ["math"])).toBe(true);
    expect(matchesLabelFilter("missing", ALL, ["g7"])).toBe(false);
  });
});

describe("roomPower", () => {
  const option = (id: string, permissions: ("rooms.book" | "rooms.manage")[] = []) => ({ id, label: id, sortOrder: 0, permissions });
  const category = (id: string, adminAssigned: boolean, options: ReturnType<typeof option>[]): ProfileCategory => ({
    id, name: id, multiSelect: true, required: false, adminAssigned, sortOrder: 0, options,
  });
  const role = category("role", true, [option("teacher", ["rooms.book"]), option("keeper", ["rooms.manage"])]);
  const free = category("free", false, [option("x", ["rooms.manage"])]);

  it("reads the strongest room power off admin-assigned labels", () => {
    expect(roomPower([role], ["teacher"], "viewer")).toBe("book");
    expect(roomPower([role], ["teacher", "keeper"], "editor")).toBe("manage");
    expect(roomPower([role], [], "viewer")).toBeNull();
  });
  it("ignores free categories and gives admins management", () => {
    expect(roomPower([free], ["x"], "viewer")).toBeNull();
    expect(roomPower([], [], "admin")).toBe("manage");
  });
});
