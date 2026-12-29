import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray, like } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { createDraft, createPublishedEvent, updateDraft } from "@/lib/events/crud";
import { listReviewDrafts, publishDrafts } from "@/lib/events/draft-review";
import type { EventDraftInput } from "@/lib/validations/events";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const PREFIX = "BATCHPUB ";
type User = { id: string; schoolId: string; role: "editor" | "admin" };

async function makeUser(schoolId = testSchoolA, role: User["role"] = "editor"): Promise<User> {
  const id = randomUUID();
  const email = `batch-${id}@test`;
  await testDb!.insert(schema.staffUsers).values({ id, schoolId, email, fullName: email, role, status: "active" });
  return { id, schoolId, role };
}

async function typeId(schoolId: string, key = "trip"): Promise<string> {
  const types = await testDb!.select().from(schema.eventTypes).where(eq(schema.eventTypes.schoolId, schoolId));
  return types.find((type) => type.key === key)!.id;
}

const at = (time: string, day = "10") => `2033-03-${day}T${time}:00+02:00`;

async function makeDraft(user: User, title: string, fields: Partial<EventDraftInput> = {}) {
  const { id } = await createDraft(user.schoolId, user.id, fields.eventTypeId ?? (await typeId(user.schoolId)));
  const saved = await updateDraft(user.schoolId, id, user.id, false, {
    title: PREFIX + title, startAt: at("08:00"), endAt: at("12:00"), grades: [8], ...fields,
  }, null);
  if (saved.status !== "ok") throw new Error(saved.status);
  return { id, version: saved.version };
}

const statusOf = async (id: string) =>
  (await testDb!.select().from(schema.events).where(eq(schema.events.id, id)))[0].status;
const revisionsOf = (ids: string[]) =>
  testDb!.select().from(schema.eventRevisions).where(inArray(schema.eventRevisions.eventId, ids));

describe.skipIf(skipIfNoTestDb)("review and publish several drafts", () => {
  let teacher: User;

  beforeAll(async () => {
    if (shouldSkip()) return;
    await testDb!
      .insert(schema.eventTypes)
      .values({ schoolId: testSchoolA, key: "exam", labelHe: "מבחן", labelEn: "Exam", colorHex: "#0000ff", glyph: "E" })
      .onConflictDoNothing();
  });

  beforeEach(async () => {
    if (shouldSkip()) return;
    await testDb!.delete(schema.events).where(like(schema.events.title, `${PREFIX}%`));
    teacher = await makeUser();
  });

  it("publishes the good drafts and reports each of the others", async () => {
    const good = await makeDraft(teacher, "good");
    const stale = await makeDraft(teacher, "stale");
    await updateDraft(testSchoolA, stale.id, teacher.id, false, { description: "not seen" }, null);
    const incomplete = await makeDraft(teacher, "incomplete", { grades: [] });
    const alsoGood = await makeDraft(teacher, "also good");

    expect(await publishDrafts(teacher, [good, stale, incomplete, alsoGood])).toEqual([
      { id: good.id, status: "published" },
      { id: stale.id, status: "changed" },
      { id: incomplete.id, status: "incomplete" },
      { id: alsoGood.id, status: "published" },
    ]);
    expect(await Promise.all([good, stale, incomplete, alsoGood].map(({ id }) => statusOf(id)))).toEqual([
      "approved", "draft", "draft", "approved",
    ]);
    const revisions = await revisionsOf([good.id, stale.id, incomplete.id, alsoGood.id]);
    expect(revisions.map((row) => row.eventId).sort()).toEqual([good.id, alsoGood.id].sort());
    for (const row of revisions) {
      expect(row).toMatchObject({ decision: "published", decidedBy: teacher.id, schoolId: testSchoolA });
    }
  });

  it("does not publish a draft twice", async () => {
    const draft = await makeDraft(teacher, "twice");
    const results = await Promise.all([publishDrafts(teacher, [draft]), publishDrafts(teacher, [draft])]);
    expect(results.flat().map((result) => result.status).sort()).toEqual(["gone", "published"]);
    expect(await revisionsOf([draft.id])).toHaveLength(1);
  });

  it("does not publish a deleted draft", async () => {
    const draft = await makeDraft(teacher, "deleted");
    await testDb!.update(schema.events).set({ deletedAt: new Date() }).where(eq(schema.events.id, draft.id));
    expect(await publishDrafts(teacher, [draft])).toEqual([{ id: draft.id, status: "gone" }]);
    expect(await statusOf(draft.id)).toBe("draft");
  });

  it("neither lists nor publishes a colleague's draft, also for an admin", async () => {
    const draft = await makeDraft(teacher, "mine");
    for (const role of ["editor", "admin"] as const) {
      const other = await makeUser(testSchoolA, role);
      expect(await listReviewDrafts(other)).toEqual([]);
      expect(await publishDrafts(other, [draft])).toEqual([{ id: draft.id, status: "gone" }]);
    }
    expect(await statusOf(draft.id)).toBe("draft");
  });

  it("neither lists nor publishes another school's draft", async () => {
    const outsider = await makeUser(testSchoolB, "admin");
    const theirs = await makeDraft(outsider, "school B");
    const mine = await makeDraft(teacher, "school A");
    // Even with the right author id, the school decides.
    const impostor = { ...outsider, schoolId: testSchoolA };
    expect(await listReviewDrafts(impostor)).toEqual([]);
    expect(await publishDrafts(impostor, [theirs])).toEqual([{ id: theirs.id, status: "gone" }]);
    expect(await publishDrafts(teacher, [theirs, mine])).toEqual([
      { id: theirs.id, status: "gone" },
      { id: mine.id, status: "published" },
    ]);
    expect(await statusOf(theirs.id)).toBe("draft");
    expect(await revisionsOf([theirs.id])).toEqual([]);
  });

  it("holds an editor to the grades and types they may use now, and an admin to none", async () => {
    const examType = await typeId(testSchoolA, "exam");
    const admin = await makeUser(testSchoolA, "admin");
    const adminDraft = await makeDraft(admin, "admin", { grades: [12], eventTypeId: examType });
    const allowed = await makeDraft(teacher, "allowed");
    const grade = await makeDraft(teacher, "grade", { grades: [8, 9] });
    const type = await makeDraft(teacher, "type", { eventTypeId: examType });
    await testDb!.insert(schema.editorScopes).values([
      { staffUserId: teacher.id, schoolId: testSchoolA, scopeKind: "grade", scopeValue: "8" },
      { staffUserId: teacher.id, schoolId: testSchoolA, scopeKind: "event_type", scopeValue: "trip" },
    ]);
    const listed = new Map((await listReviewDrafts(teacher)).map((draft) => [draft.id, draft.allowed]));
    expect([allowed, grade, type].map(({ id }) => listed.get(id))).toEqual([true, false, false]);
    expect((await publishDrafts(teacher, [allowed, grade, type])).map((result) => result.status)).toEqual([
      "published", "not_allowed", "not_allowed",
    ]);
    expect(await publishDrafts(admin, [adminDraft])).toEqual([{ id: adminDraft.id, status: "published" }]);
  });

  it("lists what would become public, and what a new draft still lacks", async () => {
    const full = await makeDraft(teacher, "full", { grades: [9, 8], description: "כובע", location: "דנה" });
    const { id: empty } = await createDraft(testSchoolA, teacher.id, await typeId(testSchoolA));
    const drafts = await listReviewDrafts(teacher);
    expect(drafts.find((draft) => draft.id === full.id)).toMatchObject({
      version: full.version, title: `${PREFIX}full`, startDate: "2033-03-10", endDate: "2033-03-10", startTime: "08:00",
      endTime: "12:00", allDay: false, grades: [8, 9], responsible: "דנה", description: "כובע", missing: [], allowed: true, conflicts: [],
    });
    expect(drafts.find((draft) => draft.id === empty)?.missing).toEqual(["title", "time", "grades"]);
  });

  it("shows conflicts with published events and with the other drafts", async () => {
    const eventTypeId = await typeId(testSchoolA);
    await createPublishedEvent(testSchoolA, teacher.id, {
      title: `${PREFIX}published`, startAt: at("09:00"), endAt: at("10:00"), eventTypeId, grades: [8],
    });
    const first = await makeDraft(teacher, "first");
    const second = await makeDraft(teacher, "second", { startAt: at("11:00"), endAt: at("13:00") });
    const twin = await makeDraft(teacher, "twin", { startAt: at("08:00", "20"), endAt: at("09:00", "20") });
    const twinLater = await makeDraft(teacher, "twin", { startAt: at("15:00", "20"), endAt: at("16:00", "20") });
    const otherGrade = await makeDraft(teacher, "other grade", { grades: [12] });
    const byId = new Map((await listReviewDrafts(teacher)).map((draft) => [
      draft.id, draft.conflicts.map(({ kind, title, isDraft }) => `${kind} ${title.replace(PREFIX, "")} ${isDraft}`).sort(),
    ]));
    expect(byId.get(first.id)).toEqual(["overlap published false", "overlap second true"]);
    expect(byId.get(second.id)).toEqual(["overlap first true"]);
    expect(byId.get(twin.id)).toEqual(["duplicate twin true"]);
    expect(byId.get(twinLater.id)).toEqual(["duplicate twin true"]);
    expect(byId.get(otherGrade.id)).toEqual([]);
  });
});
