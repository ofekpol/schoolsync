import "server-only";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { auditLog, eventGrades, events } from "@/lib/db/schema";
import type { SchoolTx } from "@/lib/events/crud";
import type { EventQuickPublishInput } from "@/lib/validations/events";

export type AgentDraftResult = { status: "saved" | "existing"; id: string } | { status: "not_a_draft" };

function toColumns(input: EventQuickPublishInput) {
  return {
    title: input.title,
    description: input.description ?? null,
    location: input.location ?? null,
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
    allDay: input.allDay ?? false,
    eventTypeId: input.eventTypeId,
  };
}

type DraftColumns = ReturnType<typeof toColumns>;

/** This teacher's own live drafts: never a published event or a colleague's draft, also for admins. */
function ownDraft(staffId: string) {
  return and(eq(events.createdBy, staffId), eq(events.status, "draft"), isNull(events.deletedAt));
}

async function insertGrades(tx: SchoolTx, schoolId: string, eventId: string, grades: number[]): Promise<void> {
  await tx.insert(eventGrades).values(grades.map((grade) => ({ eventId, grade, schoolId })));
}

async function recordSave(tx: SchoolTx, schoolId: string, staffId: string, eventId: string, clientId: string): Promise<void> {
  await tx.insert(auditLog).values({
    schoolId, actorStaffId: staffId, action: "mcp_draft_saved", targetTable: "events", targetId: eventId, payload: { clientId },
  });
}

async function findIdenticalDraft(
  tx: SchoolTx,
  staffId: string,
  columns: DraftColumns,
  grades: number[],
): Promise<string | null> {
  const drafts = await tx
    .select({
      id: events.id,
      description: events.description,
      location: events.location,
      allDay: events.allDay,
      grades: sql<number[]>`array(select ${eventGrades.grade}::int from ${eventGrades} where ${eventGrades.eventId} = ${events.id} order by 1)`,
    })
    .from(events)
    .where(
      and(
        ownDraft(staffId),
        eq(events.title, columns.title),
        eq(events.startAt, columns.startAt),
        eq(events.endAt, columns.endAt),
        eq(events.eventTypeId, columns.eventTypeId),
      ),
    )
    .orderBy(asc(events.createdAt));
  const wanted = [...grades].sort((a, b) => a - b).join();
  const match = drafts.find(
    (draft) =>
      draft.grades.join() === wanted &&
      draft.allDay === columns.allDay &&
      (draft.description || null) === (columns.description || null) &&
      (draft.location || null) === (columns.location || null),
  );
  return match?.id ?? null;
}

/**
 * Saves an event an agent prepared as a draft; never publishes. With `draftId` it replaces
 * that draft, and the UPDATE itself requires the teacher's own live draft, so an event published
 * a moment earlier stays untouched. Without it, an identical draft is returned instead of a
 * second one, because agents repeat calls after a timeout.
 */
export async function saveAgentDraft(
  schoolId: string,
  staffId: string,
  input: EventQuickPublishInput,
  clientId: string,
  draftId?: string,
): Promise<AgentDraftResult> {
  const columns = toColumns(input);
  return withSchool(schoolId, async (tx): Promise<AgentDraftResult> => {
    if (draftId) {
      const [updated] = await tx
        .update(events)
        .set({ ...columns, version: sql`${events.version} + 1`, updatedAt: new Date() })
        .where(and(eq(events.id, draftId), ownDraft(staffId)))
        .returning({ id: events.id });
      if (!updated) return { status: "not_a_draft" };
      await tx.delete(eventGrades).where(eq(eventGrades.eventId, draftId));
      await insertGrades(tx, schoolId, draftId, input.grades);
      await recordSave(tx, schoolId, staffId, draftId, clientId);
      return { status: "saved", id: draftId };
    }
    // Two simultaneous retries would otherwise both find no draft and insert one each.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`agent_draft:${staffId}`}))`);
    const existing = await findIdenticalDraft(tx, staffId, columns, input.grades);
    if (existing) return { status: "existing", id: existing };
    const [created] = await tx
      .insert(events)
      .values({ ...columns, schoolId, createdBy: staffId, status: "draft", version: 1 })
      .returning({ id: events.id });
    await insertGrades(tx, schoolId, created.id, input.grades);
    await recordSave(tx, schoolId, staffId, created.id, clientId);
    return { status: "saved", id: created.id };
  });
}
