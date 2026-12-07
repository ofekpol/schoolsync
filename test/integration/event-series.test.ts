import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, asc, eq, isNull } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { StaffUserRecord } from "@/lib/db/staff";
import { getAgendaSignatureForSchool } from "@/lib/views/agenda";
import { jsonRequest } from "./rooms-helpers";
import { shouldSkip, skipIfNoTestDb, testDb, testSchoolA } from "./setup";

const getStaffUserMock = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  getStaffUser: (...args: unknown[]) => getStaffUserMock(...args),
}));

import { POST } from "@/app/api/v1/events/route";
import { DELETE, PATCH } from "@/app/api/v1/events/[id]/route";
import { createDraft } from "@/lib/events/crud";
import { publishEventSeries } from "@/lib/events/series";

// Sunday 2026-12-06, 08:00 Jerusalem.
const NOW = new Date("2026-12-06T06:00:00Z");
const RULE = { days: [0, 3], intervalWeeks: 1, until: "2026-12-20" };

async function ensureEditor(email: string): Promise<StaffUserRecord> {
  const [existing] = await testDb!.select().from(schema.staffUsers).where(eq(schema.staffUsers.email, email));
  const row =
    existing ??
    (await testDb!
      .insert(schema.staffUsers)
      .values({ id: randomUUID(), schoolId: testSchoolA, email, fullName: email, role: "editor", status: "active" })
      .returning())[0];
  await testDb!
    .insert(schema.editorScopes)
    .values({ staffUserId: row.id, schoolId: testSchoolA, scopeKind: "grade", scopeValue: "7" })
    .onConflictDoNothing();
  return { ...row, schoolSlug: null, mustChangePassword: false } as StaffUserRecord;
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe.skipIf(skipIfNoTestDb)("event series API", () => {
  let owner: StaffUserRecord;
  let other: StaffUserRecord;
  let eventTypeId: string;

  beforeAll(async () => {
    if (shouldSkip()) return;
    owner = await ensureEditor("series-owner@test");
    other = await ensureEditor("series-other@test");
    const [type] = await testDb!
      .select({ id: schema.eventTypes.id })
      .from(schema.eventTypes)
      .where(eq(schema.eventTypes.schoolId, testSchoolA))
      .limit(1);
    eventTypeId = type.id;
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    getStaffUserMock.mockResolvedValue(owner);
  });
  afterEach(() => vi.useRealTimers());

  function body(title: string, recurrence: unknown = RULE) {
    return {
      title, eventTypeId, grades: [7], publish: true, allDay: false,
      startAt: "2026-12-06T10:00:00+02:00", endAt: "2026-12-06T11:00:00+02:00", recurrence,
    };
  }

  async function createSeries(title: string) {
    const res = await POST(jsonRequest("/api/v1/events", "POST", body(title)));
    expect(res.status).toBe(201);
    const { seriesId } = (await res.json()) as { seriesId: string };
    return seriesId;
  }

  function occurrences(seriesId: string) {
    return testDb!.select().from(schema.events).where(eq(schema.events.seriesId, seriesId)).orderBy(asc(schema.events.startAt));
  }

  it("publishes one event per date, each at 10:00–11:00 Jerusalem", async () => {
    const rows = await occurrences(await createSeries(`s-${randomUUID()}`));
    expect(rows.map((row) => row.startAt.toISOString())).toEqual([
      "2026-12-06T08:00:00.000Z", "2026-12-09T08:00:00.000Z", "2026-12-13T08:00:00.000Z",
      "2026-12-16T08:00:00.000Z", "2026-12-20T08:00:00.000Z",
    ]);
    expect(rows.every((row) => row.status === "approved" && row.endAt.getTime() - row.startAt.getTime() === 3_600_000)).toBe(true);
  });

  it("rejects a rule with no dates and writes nothing", async () => {
    const title = `none-${randomUUID()}`;
    const res = await POST(jsonRequest("/api/v1/events", "POST", body(title, { ...RULE, until: "2026-12-05" })));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "no_occurrences" });
    expect(await testDb!.select().from(schema.events).where(eq(schema.events.title, title))).toHaveLength(0);
  });

  it("rejects a series that starts before the school year", async () => {
    const title = `early-${randomUUID()}`;
    const early = { ...body(title), startAt: "2025-12-07T10:00:00+02:00", endAt: "2025-12-07T11:00:00+02:00" };
    const res = await POST(jsonRequest("/api/v1/events", "POST", early));
    expect(await res.json()).toEqual({ error: "out_of_range" });
    expect(await testDb!.select().from(schema.events).where(eq(schema.events.title, title))).toHaveLength(0);
  });

  it("leaves the draft unpublished when the series cannot be written", async () => {
    const draft = await createDraft(testSchoolA, owner.id, eventTypeId);
    const badRule = { ...RULE, until: "2026-12-01" }; // until < start date: the series insert fails its check
    await expect(publishEventSeries(testSchoolA, owner.id, draft.id, ["2026-12-06"], badRule)).rejects.toThrow();
    const [row] = await testDb!.select().from(schema.events).where(eq(schema.events.id, draft.id));
    expect(row.status).toBe("draft");
  });

  it("rejects a start date whose weekday is not in the rule", async () => {
    const res = await POST(jsonRequest("/api/v1/events", "POST", body(`x-${randomUUID()}`, { ...RULE, days: [1] })));
    expect(await res.json()).toEqual({ error: "start_not_in_days" });
  });

  it("cancels one occurrence and leaves the others", async () => {
    const rows = await occurrences(await createSeries(`one-${randomUUID()}`));
    const res = await DELETE(jsonRequest(`/api/v1/events/${rows[1].id}`, "DELETE"), ctx(rows[1].id));
    expect(res.status).toBe(200);
    const after = await occurrences(rows[0].seriesId!);
    expect(after.map((row) => row.status)).toEqual(["approved", "canceled", "approved", "approved", "approved"]);
  });

  it("hides the whole series from today on and changes the public signature", async () => {
    const rows = await occurrences(await createSeries(`all-${randomUUID()}`));
    const before = await getAgendaSignatureForSchool(testSchoolA, {});
    const res = await DELETE(jsonRequest(`/api/v1/events/${rows[2].id}?scope=series`, "DELETE"), ctx(rows[2].id));
    expect(res.status).toBe(200);
    const visible = await testDb!
      .select()
      .from(schema.events)
      .where(and(eq(schema.events.seriesId, rows[0].seriesId!), isNull(schema.events.deletedAt)));
    expect(visible).toHaveLength(0);
    expect(await getAgendaSignatureForSchool(testSchoolA, {})).not.toBe(before);
  });

  it("edits every upcoming occurrence, each on its own date, and keeps a canceled one canceled", async () => {
    const rows = await occurrences(await createSeries(`edit-${randomUUID()}`));
    await DELETE(jsonRequest(`/api/v1/events/${rows[4].id}`, "DELETE"), ctx(rows[4].id));
    const patch = {
      title: "B", eventTypeId, grades: [7], allDay: false,
      startAt: "2026-12-09T12:00:00+02:00", endAt: "2026-12-09T13:00:00+02:00",
    };
    const res = await PATCH(jsonRequest(`/api/v1/events/${rows[1].id}?scope=series`, "PATCH", patch), ctx(rows[1].id));
    expect(res.status).toBe(200);
    const after = await occurrences(rows[0].seriesId!);
    expect(after.slice(0, 4).map((row) => [row.title, row.startAt.toISOString()])).toEqual([
      ["B", "2026-12-06T10:00:00.000Z"], ["B", "2026-12-09T10:00:00.000Z"],
      ["B", "2026-12-13T10:00:00.000Z"], ["B", "2026-12-16T10:00:00.000Z"],
    ]);
    expect(after.slice(0, 4).map((row, index) => row.version - rows[index].version)).toEqual([1, 1, 1, 1]);
    expect(after[4].status).toBe("canceled");
  });

  it("refuses series changes by an editor who did not create the series", async () => {
    const rows = await occurrences(await createSeries(`own-${randomUUID()}`));
    getStaffUserMock.mockResolvedValue(other);
    const del = await DELETE(jsonRequest(`/api/v1/events/${rows[0].id}?scope=series`, "DELETE"), ctx(rows[0].id));
    expect(del.status).toBe(404);
    const patch = { title: "X", eventTypeId, grades: [7], startAt: "2026-12-06T12:00:00+02:00", endAt: "2026-12-06T13:00:00+02:00" };
    const res = await PATCH(jsonRequest(`/api/v1/events/${rows[0].id}?scope=series`, "PATCH", patch), ctx(rows[0].id));
    expect(res.status).toBe(404);
    expect((await occurrences(rows[0].seriesId!)).every((row) => row.status === "approved" && row.title !== "X")).toBe(true);
  });

  it("rejects an unknown scope", async () => {
    const id = randomUUID();
    const res = await DELETE(jsonRequest(`/api/v1/events/${id}?scope=all`, "DELETE"), ctx(id));
    expect(res.status).toBe(400);
  });
});
