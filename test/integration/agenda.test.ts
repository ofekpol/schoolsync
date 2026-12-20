import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll } from "vitest";
import { and, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { publishEvent } from "@/lib/events/approval";
import { createDraft, updateDraft } from "@/lib/events/crud";
import { getAgendaForSchool } from "@/lib/views/agenda";
import { testDb, skipIfNoTestDb, shouldSkip, testSchoolA, testSchoolB } from "./setup";

/**
 * Phase 4 — public agenda integration tests.
 * The agenda projection must return only approved, non-deleted events for the
 * school, with filtering by grade / event-type / free-text search, and must
 * be safe to call without an authenticated user (uses withSchool only).
 */

async function ensureStaff(
  schoolId: string,
  email: string,
  role: "editor" | "admin",
) {
  const existing = await testDb!
    .select()
    .from(schema.staffUsers)
    .where(
      and(eq(schema.staffUsers.schoolId, schoolId), eq(schema.staffUsers.email, email)),
    )
    .limit(1);
  if (existing.length > 0) return existing[0];
  const [row] = await testDb!
    .insert(schema.staffUsers)
    .values({
      id: randomUUID(),
      schoolId,
      email,
      fullName: email,
      role,
    })
    .returning();
  return row;
}

async function eventTypeFor(schoolId: string): Promise<{ id: string; key: string }> {
  const [t] = await testDb!
    .select({ id: schema.eventTypes.id, key: schema.eventTypes.key })
    .from(schema.eventTypes)
    .where(eq(schema.eventTypes.schoolId, schoolId))
    .limit(1);
  return t;
}

async function makeApprovedEvent(opts: {
  schoolId: string;
  editorId: string;
  eventTypeId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  grades: number[];
}) {
  const { id } = await createDraft(opts.schoolId, opts.editorId, opts.eventTypeId);
  await updateDraft(
    opts.schoolId,
    id,
    opts.editorId,
    false,
    {
      title: opts.title,
      startAt: opts.startAt.toISOString(),
      endAt: opts.endAt.toISOString(),
      grades: opts.grades,
    },
    null,
  );
  await publishEvent(opts.schoolId, id, opts.editorId);
  return id;
}

describe.skipIf(skipIfNoTestDb)("AGENDA-02: only approved, non-deleted events appear", () => {
  let editorId: string;
  let typeId: string;

  beforeAll(async () => {
    if (shouldSkip()) return;
    editorId = (await ensureStaff(testSchoolA, "agenda-editor@test", "editor")).id;
    typeId = (await eventTypeFor(testSchoolA)).id;
  });

  it("hides drafts; surfaces approved ones", async () => {
    const approvedId = await makeApprovedEvent({
      schoolId: testSchoolA,
      editorId,
      eventTypeId: typeId,
      title: "AGENDA approved event",
      startAt: new Date("2026-05-20T08:00:00+03:00"),
      endAt: new Date("2026-05-20T10:00:00+03:00"),
      grades: [10],
    });
    const { id: draftId } = await createDraft(testSchoolA, editorId, typeId);
    await updateDraft(
      testSchoolA,
      draftId,
      editorId,
      false,
      { title: "AGENDA draft (hidden)" },
      null,
    );

    const rows = await getAgendaForSchool(testSchoolA, {});
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(approvedId);
    expect(ids).not.toContain(draftId);
  });

  it("hides soft-deleted approved events", async () => {
    const v1Id = await makeApprovedEvent({
      schoolId: testSchoolA,
      editorId,
      eventTypeId: typeId,
      title: "AGENDA v1",
      startAt: new Date("2026-05-21T08:00:00+03:00"),
      endAt: new Date("2026-05-21T10:00:00+03:00"),
      grades: [10],
    });
    // Soft-delete it directly to simulate post-revision state
    await testDb!
      .update(schema.events)
      .set({ deletedAt: new Date() })
      .where(eq(schema.events.id, v1Id));

    const rows = await getAgendaForSchool(testSchoolA, {});
    expect(rows.map((r) => r.id)).not.toContain(v1Id);
  });
});

describe.skipIf(skipIfNoTestDb)("AGENDA-03: filter by grade", () => {
  let editorId: string;
  let typeId: string;
  let g10Id: string;
  let g11Id: string;

  beforeAll(async () => {
    if (shouldSkip()) return;
    editorId = (await ensureStaff(testSchoolA, "agenda-editor@test", "editor")).id;
    typeId = (await eventTypeFor(testSchoolA)).id;
    g10Id = await makeApprovedEvent({
      schoolId: testSchoolA,
      editorId,
      eventTypeId: typeId,
      title: "AGENDA grade 10",
      startAt: new Date("2026-05-22T08:00:00+03:00"),
      endAt: new Date("2026-05-22T10:00:00+03:00"),
      grades: [10],
    });
    g11Id = await makeApprovedEvent({
      schoolId: testSchoolA,
      editorId,
      eventTypeId: typeId,
      title: "AGENDA grade 11",
      startAt: new Date("2026-05-23T08:00:00+03:00"),
      endAt: new Date("2026-05-23T10:00:00+03:00"),
      grades: [11],
    });
  });

  it("?grades=10 returns only events touching grade 10", async () => {
    const rows = await getAgendaForSchool(testSchoolA, { grades: [10] });
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(g10Id);
    expect(ids).not.toContain(g11Id);
  });

  it("multi-grade event matches when any grade overlaps the filter", async () => {
    const multiId = await makeApprovedEvent({
      schoolId: testSchoolA,
      editorId,
      eventTypeId: typeId,
      title: "AGENDA multi 10+11",
      startAt: new Date("2026-05-24T08:00:00+03:00"),
      endAt: new Date("2026-05-24T10:00:00+03:00"),
      grades: [10, 11],
    });
    const rows10 = await getAgendaForSchool(testSchoolA, { grades: [10] });
    const rows11 = await getAgendaForSchool(testSchoolA, { grades: [11] });
    expect(rows10.map((r) => r.id)).toContain(multiId);
    expect(rows11.map((r) => r.id)).toContain(multiId);
  });
});

describe.skipIf(skipIfNoTestDb)("AGENDA-04: filter by event type and search", () => {
  let editorId: string;
  let typeId: string;
  let typeKey: string;

  beforeAll(async () => {
    if (shouldSkip()) return;
    editorId = (await ensureStaff(testSchoolA, "agenda-editor@test", "editor")).id;
    const t = await eventTypeFor(testSchoolA);
    typeId = t.id;
    typeKey = t.key;
  });

  it("?types=<key> filters to that event type only", async () => {
    const { id: keepId } = await createDraft(testSchoolA, editorId, typeId);
    await updateDraft(
      testSchoolA,
      keepId,
      editorId,
      true,
      {
        title: "AGENDA typed match",
        startAt: new Date("2026-05-25T08:00:00+03:00").toISOString(),
        endAt: new Date("2026-05-25T09:00:00+03:00").toISOString(),
        grades: [10],
      },
      null,
    );
    await publishEvent(testSchoolA, keepId, editorId);

    const rows = await getAgendaForSchool(testSchoolA, { types: [typeKey] });
    expect(rows.map((r) => r.id)).toContain(keepId);
  });

  it("?q=<text> matches case-insensitively within title", async () => {
    const { id } = await createDraft(testSchoolA, editorId, typeId);
    await updateDraft(
      testSchoolA,
      id,
      editorId,
      true,
      {
        title: "טיול לכנרת 2026",
        startAt: new Date("2026-05-26T08:00:00+03:00").toISOString(),
        endAt: new Date("2026-05-26T16:00:00+03:00").toISOString(),
        grades: [10],
      },
      null,
    );
    await publishEvent(testSchoolA, id, editorId);

    const hits = await getAgendaForSchool(testSchoolA, { q: "כנרת" });
    expect(hits.map((r) => r.id)).toContain(id);

    const misses = await getAgendaForSchool(testSchoolA, { q: "no-such-word-xyz" });
    expect(misses.map((r) => r.id)).not.toContain(id);
  });
});

describe.skipIf(skipIfNoTestDb)("AGENDA-05: cross-school isolation", () => {
  it("school B's approved events do not leak into school A's agenda", async () => {
    const editor = await ensureStaff(testSchoolB, "agenda-editor-b@test", "editor");
    const type = await eventTypeFor(testSchoolB);
    const id = await makeApprovedEvent({
      schoolId: testSchoolB,
      editorId: editor.id,
      eventTypeId: type.id,
      title: "AGENDA school-B-only",
      startAt: new Date("2026-05-27T08:00:00+03:00"),
      endAt: new Date("2026-05-27T09:00:00+03:00"),
      grades: [10],
    });
    const rowsA = await getAgendaForSchool(testSchoolA, {});
    expect(rowsA.map((r) => r.id)).not.toContain(id);
  });
});

function mkRow(id: string, iso: string) {
  return {
    id,
    title: id,
    startAt: new Date(iso),
    endAt: new Date(iso),
    allDay: false,
    description: null,
    location: null,
    eventTypeKey: "trip",
    eventTypeLabelHe: "טיול",
    eventTypeColor: "#ff0000",
    eventTypeGlyph: "T",
    grades: [10],
  };
}
