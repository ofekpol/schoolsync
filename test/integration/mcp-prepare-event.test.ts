import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { AI_DAILY_LIMITS } from "@/lib/ai/quota";
import { createPublishedEvent, updateDraft } from "@/lib/events/crud";
import { publishEvent } from "@/lib/events/approval";
import type { AgentEvent } from "@/lib/mcp/event-input";
import { getEventOptions, type AgentUser } from "@/lib/mcp/options";
import { prepareEvent, type PrepareResult } from "@/lib/mcp/prepare-event";
import { getAgendaForSchool } from "@/lib/views/agenda";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA, testSchoolB } from "./setup";

const PREFIX = "MCPPREP ";
const ORIGIN = "https://app.test";
const CLIENT = "agent-client";
const valid: AgentEvent = {
  title: `${PREFIX}טיול שנתי`,
  startDate: "2032-03-10",
  startTime: "08:00",
  endTime: "12:00",
  eventTypeKey: "trip",
  grades: [8],
};

async function makeUser(schoolId: string, role: "editor" | "admin"): Promise<AgentUser> {
  const id = randomUUID();
  const email = `mcp-${id}@test`;
  await testDb!.insert(schema.staffUsers).values({ id, schoolId, email, fullName: email, role, status: "active" });
  return { id, schoolId, role, status: "active", email, fullName: email, mustChangePassword: false };
}

async function rows(schoolId = testSchoolA) {
  return testDb!
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.schoolId, schoolId), like(schema.events.title, `${PREFIX}%`)));
}

async function gradesOf(eventId: string): Promise<number[]> {
  const found = await testDb!.select().from(schema.eventGrades).where(eq(schema.eventGrades.eventId, eventId));
  return found.map((row) => row.grade).sort((a, b) => a - b);
}

function ready(result: PrepareResult) {
  if (result.status !== "ready_for_review") throw new Error(JSON.stringify(result));
  return result;
}

describe.skipIf(skipIfNoTestDb)("prepareEvent", () => {
  let teacher: AgentUser;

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
    teacher = await makeUser(testSchoolA, "editor");
  });

  it("saves a complete event as a draft and returns the review link", async () => {
    const result = ready(await prepareEvent(teacher, { ...valid, grades: [9, 8], responsible: "דנה" }, ORIGIN, CLIENT));
    const [row, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ id: result.draftId, status: "draft", createdBy: teacher.id, location: "דנה" });
    expect(await gradesOf(row.id)).toEqual([8, 9]);
    expect(result.reviewUrl).toBe(`${ORIGIN}/events/new?resumeId=${row.id}`);
    expect(result.reviewAllUrl).toBe(`${ORIGIN}/events/drafts`);
    expect(result.nextStep).toMatch(/not published.*do not open it, sign in or publish/i);
    expect(result.nextStep).toMatch(/reviewAllUrl.*never open it/i);
    expect(result.summary).toMatchObject({
      startDate: "2032-03-10",
      weekday: { he: "יום רביעי", en: "Wednesday" },
      time: "08:00-12:00",
      grades: ["ח", "ט"],
      eventType: "טיול",
      responsible: "דנה",
    });
    expect(result.warnings).toEqual([]);
  });

  it("asks instead of saving while the end time is missing", async () => {
    const result = await prepareEvent(teacher, { ...valid, endTime: undefined }, ORIGIN, CLIENT);
    expect(result).toMatchObject({
      status: "needs_details",
      problems: [{ field: "endTime", reason: "missing" }],
      instruction: "Ask the user for these details. Do not guess or fill them in yourself. Nothing was saved.",
    });
    expect(await rows()).toEqual([]);
  });

  it("returns the same draft when the agent repeats a call, even at the same moment", async () => {
    const [first, second] = (
      await Promise.all([prepareEvent(teacher, valid, ORIGIN, CLIENT), prepareEvent(teacher, valid, ORIGIN, CLIENT)])
    ).map(ready);
    expect(second.draftId).toBe(first.draftId);
    expect(JSON.stringify([first.warnings, second.warnings])).toContain("identical draft");
    expect(await rows()).toHaveLength(1);
  });

  it("still recognises the draft after the teacher saved it with empty fields", async () => {
    const first = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    await testDb!.update(schema.events).set({ description: "", location: "" }).where(eq(schema.events.id, first.draftId));
    expect(ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT)).draftId).toBe(first.draftId);
  });

  it("does not hide a changed description behind the earlier draft", async () => {
    const first = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    const second = ready(await prepareEvent(teacher, { ...valid, description: "להביא כובע" }, ORIGIN, CLIENT));
    expect(second.draftId).not.toBe(first.draftId);
  });

  it("corrects the same draft when given its id", async () => {
    const { draftId } = ready(await prepareEvent(teacher, { ...valid, description: "ישן" }, ORIGIN, CLIENT));
    const fixed = ready(await prepareEvent(teacher, { ...valid, draftId, endTime: "13:00", grades: [9] }, ORIGIN, CLIENT));
    expect(fixed.draftId).toBe(draftId);
    const [row, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(row.endAt.toISOString()).toBe(new Date("2032-03-10T13:00:00+02:00").toISOString());
    expect(row).toMatchObject({ status: "draft", version: 2, description: null });
    expect(await gradesOf(draftId)).toEqual([9]);
  });

  it("does not touch an event the teacher already published", async () => {
    const { draftId } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    await publishEvent(testSchoolA, draftId, teacher.id);
    const [before] = await rows();
    expect(before.status).toBe("approved");
    expect(await prepareEvent(teacher, { ...valid, draftId, endTime: "13:00" }, ORIGIN, CLIENT)).toEqual({
      status: "refused",
      reason: "not_a_draft",
    });
    expect(await rows()).toEqual([before]);
  });

  it("does not touch another teacher's draft, also for an admin", async () => {
    const { draftId } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    const before = await rows();
    for (const role of ["editor", "admin"] as const) {
      const other = await makeUser(testSchoolA, role);
      expect(await prepareEvent(other, { ...valid, draftId, endTime: "13:00" }, ORIGIN, CLIENT)).toMatchObject({ reason: "not_a_draft" });
    }
    expect(await rows()).toEqual(before);
  });

  it("does not touch a draft of another school", async () => {
    const other = await makeUser(testSchoolB, "admin");
    const { draftId } = ready(await prepareEvent(other, valid, ORIGIN, CLIENT));
    const before = await rows(testSchoolB);
    expect(await prepareEvent(teacher, { ...valid, draftId }, ORIGIN, CLIENT)).toMatchObject({ reason: "not_a_draft" });
    expect(await rows(testSchoolB)).toEqual(before);
  });

  it("offers and accepts only the grades and types this teacher may use", async () => {
    await testDb!.insert(schema.editorScopes).values([
      { staffUserId: teacher.id, schoolId: testSchoolA, scopeKind: "grade", scopeValue: "8" },
      { staffUserId: teacher.id, schoolId: testSchoolA, scopeKind: "event_type", scopeValue: "trip" },
    ]);
    const options = await getEventOptions(teacher);
    expect(options.grades).toEqual([8]);
    expect(options.eventTypes.map((type) => type.key)).toEqual(["trip"]);
    expect(await prepareEvent(teacher, { ...valid, grades: [9], eventTypeKey: "exam" }, ORIGIN, CLIENT)).toMatchObject({
      problems: [{ field: "eventTypeKey", reason: "invalid" }, { field: "grades", reason: "not_allowed" }],
    });
    expect(await rows()).toEqual([]);
  });

  it("warns about an overlapping event but still prepares the draft", async () => {
    const [type] = await testDb!.select().from(schema.eventTypes).where(eq(schema.eventTypes.schoolId, testSchoolA)).limit(1);
    await createPublishedEvent(testSchoolA, teacher.id, {
      title: `${PREFIX}מבחן`, startAt: "2032-03-10T09:00:00+02:00", endAt: "2032-03-10T10:00:00+02:00", eventTypeId: type.id, grades: [8],
    });
    const { warnings } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    expect(warnings).toHaveLength(1);
    // The title is someone else's text, so it stays out of our sentence.
    expect(warnings[0].eventTitle).toBe(`${PREFIX}מבחן`);
    expect(warnings[0].message).toContain("09:00-10:00");
    expect(warnings[0].message).not.toContain(PREFIX);
  });

  it("lists only the first overlaps and counts the rest", async () => {
    const [type] = await testDb!.select().from(schema.eventTypes).where(eq(schema.eventTypes.schoolId, testSchoolA)).limit(1);
    for (let index = 0; index < 12; index++) {
      await createPublishedEvent(testSchoolA, teacher.id, {
        title: `${PREFIX}${index}`, startAt: "2032-03-10T09:00:00+02:00", endAt: "2032-03-10T10:00:00+02:00", eventTypeId: type.id, grades: [8],
      });
    }
    const { warnings } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    expect(warnings).toHaveLength(11);
    expect(warnings[10]).toEqual({ message: "2 more warnings like these are not listed." });
  });

  it("records which agent saved which draft, and only when something was saved", async () => {
    const { draftId } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    await prepareEvent(teacher, valid, ORIGIN, CLIENT);
    await prepareEvent(teacher, { ...valid, draftId: randomUUID() }, ORIGIN, CLIENT);
    const saves = await testDb!
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.actorStaffId, teacher.id), eq(schema.auditLog.action, "mcp_draft_saved")));
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ targetTable: "events", targetId: draftId, payload: { clientId: CLIENT } });
  });

  it("does not publish a change the agent made after the teacher's form was saved", async () => {
    const { draftId } = ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    const saved = await updateDraft(testSchoolA, draftId, teacher.id, false, { description: "" }, null);
    if (saved.status !== "ok") throw new Error(saved.status);
    ready(await prepareEvent(teacher, { ...valid, draftId, description: "לא נראה בטופס" }, ORIGIN, CLIENT));
    await expect(publishEvent(testSchoolA, draftId, teacher.id, saved.version)).rejects.toMatchObject({ status: 409 });
    expect((await rows())[0].status).toBe("draft");
    // Pressing publish again saves the form once more and goes through.
    const again = await updateDraft(testSchoolA, draftId, teacher.id, false, { description: "" }, null);
    if (again.status !== "ok") throw new Error(again.status);
    await publishEvent(testSchoolA, draftId, teacher.id, again.version);
    expect((await rows())[0]).toMatchObject({ status: "approved", description: "" });
  });

  it("stops at the daily limit", async () => {
    await testDb!.insert(schema.auditLog).values(
      Array.from({ length: AI_DAILY_LIMITS.mcp_prepare_event }, () => ({
        schoolId: testSchoolA, actorStaffId: teacher.id, action: "mcp_prepare_event", targetTable: "ai_requests", payload: {},
      })),
    );
    expect(await prepareEvent(teacher, valid, ORIGIN, CLIENT)).toEqual({ status: "refused", reason: "daily_limit" });
    expect(await rows()).toEqual([]);
  });

  it("keeps a prepared draft off the public calendar", async () => {
    ready(await prepareEvent(teacher, valid, ORIGIN, CLIENT));
    const agenda = await getAgendaForSchool(testSchoolA, {
      dateBounds: { startDate: "2032-03-01", endDate: "2032-03-31" },
    });
    expect(JSON.stringify(agenda)).not.toContain(PREFIX);
  });
});
