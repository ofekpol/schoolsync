import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { findDraftConflicts, type DraftConflict } from "@/lib/ai/adder/conflicts";
import { demoLimitResponse } from "@/lib/auth/demo-guard";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { withSchool } from "@/lib/db/client";
import { eventGrades, events } from "@/lib/db/schema";
import { reportServerError } from "@/lib/support/error-report";
import { MAX_REVIEW_DRAFTS, type PublishDraftResult } from "@/lib/validations/events";
import { publishInTx } from "./approval";
import type { SchoolTx } from "./crud";
import type { EventType } from "./event-type";
import { getEditorAllowedGrades, listAllowedEventTypes, listEventTypes } from "./queries";

type ReviewUser = { id: string; schoolId: string; role: string };
type MissingField = "title" | "time" | "grades";

/** When an event happens, on the Jerusalem calendar and clock. */
interface EventTimes {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
}

export interface ReviewConflict extends EventTimes {
  id: string;
  kind: DraftConflict["kind"];
  title: string;
  grades: number[];
  isDraft: boolean;
}

/** One of the user's drafts with everything that becomes public when it is published. */
export interface ReviewDraft extends EventTimes {
  id: string;
  version: number;
  title: string;
  description: string | null;
  responsible: string | null;
  grades: number[];
  eventType: EventType;
  missing: MissingField[];
  /** False when the type or a grade is outside the user's current scopes. */
  allowed: boolean;
  conflicts: ReviewConflict[];
}

const MINUTE_MS = 60_000;

/** A draft started without times holds its creation moment as both start and end. */
function missingFields(draft: { title: string; startAt: Date; endAt: Date; grades: number[] }): MissingField[] {
  const missing: MissingField[] = [];
  if (!draft.title.trim()) missing.push("title");
  if (draft.endAt.getTime() - draft.startAt.getTime() < MINUTE_MS) missing.push("time");
  if (draft.grades.length === 0) missing.push("grades");
  return missing;
}

/** The scope rules of a single publish: admins may use everything, editors their own grades and types. */
async function loadScope(user: ReviewUser) {
  const types = await listAllowedEventTypes(user);
  const typeIds = new Set(types.map((type) => type.id));
  const allowedGrades = user.role === "admin" ? null : new Set(await getEditorAllowedGrades(user.schoolId, user.id));
  return (draft: { eventTypeId: string; grades: number[] }): boolean =>
    typeIds.has(draft.eventTypeId) && (allowedGrades === null || draft.grades.every((grade) => allowedGrades.has(grade)));
}

const gradesOfEvent = sql<number[]>`array(select ${eventGrades.grade}::int from ${eventGrades} where ${eventGrades.eventId} = ${events.id} order by 1)`;

function ownDrafts(staffId: string) {
  return and(eq(events.createdBy, staffId), eq(events.status, "draft"), isNull(events.deletedAt));
}

function toTimes(event: { startAt: Date; endAt: Date; allDay: boolean }): EventTimes {
  return {
    startDate: jerusalemDateString(event.startAt),
    endDate: jerusalemDateString(event.endAt),
    startTime: jerusalemTimeString(event.startAt),
    endTime: jerusalemTimeString(event.endAt),
    allDay: event.allDay,
  };
}

function toConflict(conflict: DraftConflict): ReviewConflict {
  const { id, kind, title, grades, isDraft } = conflict;
  return { id, kind, title, grades, isDraft, ...toTimes(conflict) };
}

/** The user's own drafts, most recently changed first, ready to be checked and published together. */
export async function listReviewDrafts(user: ReviewUser): Promise<ReviewDraft[]> {
  const [rows, types, isAllowed] = await Promise.all([
    // shortcut: past MAX_REVIEW_DRAFTS the older ones appear once newer ones are published; page the list if that happens.
    withSchool(user.schoolId, (tx) =>
      tx
        .select({
          id: events.id, version: events.version, title: events.title, description: events.description,
          location: events.location, startAt: events.startAt, endAt: events.endAt, allDay: events.allDay,
          eventTypeId: events.eventTypeId, grades: gradesOfEvent,
        })
        .from(events)
        .where(ownDrafts(user.id))
        .orderBy(desc(events.updatedAt), events.id)
        .limit(MAX_REVIEW_DRAFTS),
    ),
    listEventTypes(user.schoolId),
    loadScope(user),
  ]);
  const conflicts = await findDraftConflicts(user.schoolId, rows.filter((row) => missingFields(row).length === 0));
  return rows.flatMap((row): ReviewDraft[] => {
    const eventType = types.find((type) => type.id === row.eventTypeId);
    if (!eventType) return [];
    const { id, version, title, description, location, grades } = row;
    return [{
      id, version, title, description, responsible: location, grades, ...toTimes(row),
      eventType: { id: eventType.id, key: eventType.key, labelHe: eventType.labelHe, colorHex: eventType.colorHex, glyph: eventType.glyph },
      missing: missingFields(row),
      allowed: isAllowed(row),
      conflicts: (conflicts.get(id) ?? []).map(toConflict),
    }];
  });
}

type DraftRef = { id: string; version: number };

async function publishOne(
  tx: SchoolTx, user: ReviewUser, ref: DraftRef, isAllowed: Awaited<ReturnType<typeof loadScope>>,
): Promise<PublishDraftResult["status"]> {
  // Locked, so what is checked here is what goes public.
  const [draft] = await tx
    .select({ version: events.version, title: events.title, startAt: events.startAt, endAt: events.endAt, eventTypeId: events.eventTypeId })
    .from(events)
    .where(and(eq(events.id, ref.id), ownDrafts(user.id)))
    .for("update");
  if (!draft) return "gone";
  if (draft.version !== ref.version) return "changed";
  // Read after the lock: a statement that waited for it would still show the grades from before.
  const gradeRows = await tx.select({ grade: eventGrades.grade }).from(eventGrades).where(eq(eventGrades.eventId, ref.id));
  const grades = gradeRows.map((row) => row.grade);
  if (missingFields({ ...draft, grades }).length > 0) return "incomplete";
  if (!isAllowed({ ...draft, grades })) return "not_allowed";
  await publishInTx(tx, user.schoolId, ref.id, user.id, ref.version);
  return "published";
}

/**
 * Publishes the user's own drafts at the versions they saw, each in its own transaction:
 * one that cannot be published is reported and does not hold back the others.
 */
export async function publishDrafts(user: ReviewUser, refs: DraftRef[]): Promise<PublishDraftResult[]> {
  const isAllowed = await loadScope(user);
  const results: PublishDraftResult[] = [];
  for (const ref of refs) {
    try {
      const status = await withSchool(user.schoolId, (tx) => publishOne(tx, user, ref, isAllowed));
      results.push({ id: ref.id, status });
    } catch (error) {
      // A demo school's own limit is not a fault of ours.
      if (!demoLimitResponse(error)) {
        console.error("[publish-drafts] draft not published", error);
        const path = "/api/v1/events/publish-drafts";
        await reportServerError(error, { method: "POST", path, routePath: path, routeType: "route" });
      }
      results.push({ id: ref.id, status: "failed" });
    }
  }
  return results;
}
