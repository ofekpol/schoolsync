import "server-only";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { withSchool } from "@/lib/db/client";
import { ensureActiveAcademicYear, getActiveYearRange } from "@/lib/db/schools";
import { eventGrades, eventRevisions, eventSeries, events } from "@/lib/db/schema";
import { jerusalemDateString, jerusalemWallClockToIso } from "@/lib/datetime";
import { expandWeekly, occurrenceTimes, weekdayOf, type WeeklyRule } from "@/lib/recurrence";
import type { EventQuickPublishInput } from "@/lib/validations/events";
import { publishInTx } from "./approval";
import { insertPublishedEvent, type SchoolTx } from "./crud";

type SeriesErrorCode = "no_occurrences" | "start_not_in_days" | "out_of_range";

class SeriesError extends Error {
  constructor(readonly code: SeriesErrorCode) {
    super(code);
    this.name = "SeriesError";
  }
}

/** End date (YYYY-MM-DD) of the active academic year, making the current year active when none is. */
export async function activeYearEnd(schoolId: string): Promise<string> {
  return (await activeYear(schoolId)).end;
}

async function activeYear(schoolId: string): Promise<{ start: string; end: string }> {
  await ensureActiveAcademicYear(schoolId);
  const year = await getActiveYearRange(schoolId);
  if (!year) throw new Error("active academic year missing after ensureActiveAcademicYear");
  return year;
}

/** The dates of a new series starting on `startDate`; throws SeriesError when the rule is unusable. */
async function planSeriesDates(schoolId: string, startDate: string, rule: WeeklyRule): Promise<string[]> {
  if (!rule.days.includes(weekdayOf(startDate))) throw new SeriesError("start_not_in_days");
  const year = await activeYear(schoolId);
  // Both ends inside the school year also caps the series at a year of dates.
  if (startDate < year.start || rule.until > year.end) throw new SeriesError("out_of_range");
  const dates = expandWeekly(startDate, rule);
  if (dates.length === 0) throw new SeriesError("no_occurrences");
  return dates;
}

/** `planSeriesDates` for a request: the dates, or the 400 response to return. */
export async function planSeriesOrResponse(
  schoolId: string,
  startAt: string | undefined,
  rule: WeeklyRule,
): Promise<string[] | NextResponse> {
  if (!startAt) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  try {
    return await planSeriesDates(schoolId, jerusalemDateString(new Date(startAt)), rule);
  } catch (e) {
    if (e instanceof SeriesError) return NextResponse.json({ error: e.code }, { status: 400 });
    throw e;
  }
}

/**
 * Turns a just-published event into the first occurrence of a series and publishes the rest,
 * copying its fields and Jerusalem wall-clock times. Null when the event is gone or already in a series.
 */
async function createSeriesInTx(
  tx: SchoolTx,
  schoolId: string,
  userId: string,
  firstEventId: string,
  dates: string[],
  rule: WeeklyRule,
): Promise<{ seriesId: string; count: number } | null> {
  // shortcut: one insert round-trip per occurrence (≤ ~110 in a school year); batch if it gets slow.
  const [first] = await tx
    .select()
    .from(events)
    .where(and(eq(events.id, firstEventId), eq(events.status, "approved"), isNull(events.seriesId)));
  if (!first) return null;
  const grades = await tx.select({ grade: eventGrades.grade }).from(eventGrades).where(eq(eventGrades.eventId, first.id));
  const [series] = await tx
    .insert(eventSeries)
    .values({ schoolId, days: rule.days, intervalWeeks: rule.intervalWeeks, startDate: dates[0], until: rule.until, createdBy: userId })
    .returning({ id: eventSeries.id });
  await tx.update(events).set({ seriesId: series.id }).where(eq(events.id, first.id));
  const template: Omit<EventQuickPublishInput, "startAt" | "endAt"> = {
    title: first.title,
    eventTypeId: first.eventTypeId,
    grades: grades.map((row) => row.grade),
    description: first.description ?? undefined,
    location: first.location ?? undefined,
    allDay: first.allDay,
  };
  for (const date of dates.slice(1)) {
    await insertPublishedEvent(tx, schoolId, userId, { ...template, ...occurrenceTimes(first.startAt, first.endAt, date) }, series.id);
  }
  return { seriesId: series.id, count: dates.length };
}

/** The event's series when the caller may change it (admin, or the series' creator). */
async function ownedSeriesId(tx: SchoolTx, eventId: string, userId: string, isAdmin: boolean): Promise<string | null> {
  const [row] = await tx
    .select({ seriesId: eventSeries.id, createdBy: eventSeries.createdBy })
    .from(events)
    .innerJoin(eventSeries, eq(eventSeries.id, events.seriesId))
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)));
  if (!row || (!isAdmin && row.createdBy !== userId)) return null;
  return row.seriesId;
}

function startOfToday(): Date {
  return new Date(jerusalemWallClockToIso(jerusalemDateString(new Date()), "00:00:00"));
}

/** Occurrences of the series from today on that are still shown (published or single-canceled). */
function upcoming(tx: SchoolTx, seriesId: string, statuses: ("approved" | "canceled")[]) {
  return tx
    .select()
    .from(events)
    .where(
      and(eq(events.seriesId, seriesId), inArray(events.status, statuses), isNull(events.deletedAt), gte(events.startAt, startOfToday())),
    );
}

/** Hides every occurrence of the series from today on, from every view. */
export function cancelEventSeries(
  schoolId: string,
  eventId: string,
  userId: string,
  isAdmin: boolean,
): Promise<"canceled" | "not_found"> {
  return withSchool(schoolId, async (tx) => {
    const seriesId = await ownedSeriesId(tx, eventId, userId, isAdmin);
    if (!seriesId) return "not_found" as const;
    const rows = await upcoming(tx, seriesId, ["approved", "canceled"]);
    if (rows.length === 0) return "canceled" as const;
    const now = new Date();
    await tx
      .update(events)
      .set({ deletedAt: now, updatedAt: now, version: sql`${events.version} + 1` })
      .where(inArray(events.id, rows.map((row) => row.id)));
    await tx.insert(eventRevisions).values(
      rows.map((row) => ({
        eventId: row.id, schoolId, snapshot: row as unknown as Record<string, unknown>,
        submittedBy: userId, decidedBy: userId, decision: "canceled" as const,
      })),
    );
    return "canceled" as const;
  });
}

/**
 * Applies the fields to every published occurrence of the series from today on; each keeps its own date
 * and takes the new Jerusalem wall-clock times. Canceled occurrences stay canceled.
 */
export function updateEventSeries(
  schoolId: string,
  eventId: string,
  userId: string,
  isAdmin: boolean,
  fields: EventQuickPublishInput,
): Promise<"ok" | "not_found"> {
  return withSchool(schoolId, async (tx) => {
    const seriesId = await ownedSeriesId(tx, eventId, userId, isAdmin);
    if (!seriesId) return "not_found" as const;
    const rows = await upcoming(tx, seriesId, ["approved"]);
    if (rows.length === 0) return "ok" as const;
    const ids = rows.map((row) => row.id);
    const now = new Date();
    for (const row of rows) {
      const times = occurrenceTimes(new Date(fields.startAt), new Date(fields.endAt), jerusalemDateString(row.startAt));
      await tx
        .update(events)
        .set({
          title: fields.title, eventTypeId: fields.eventTypeId, description: fields.description ?? null,
          location: fields.location ?? null, allDay: fields.allDay ?? false,
          startAt: new Date(times.startAt), endAt: new Date(times.endAt), version: row.version + 1, updatedAt: now,
        })
        .where(eq(events.id, row.id));
    }
    await tx.delete(eventGrades).where(inArray(eventGrades.eventId, ids));
    await tx.insert(eventGrades).values(ids.flatMap((id) => fields.grades.map((grade) => ({ eventId: id, grade, schoolId }))));
    await tx.insert(eventRevisions).values(
      rows.map((row) => ({
        eventId: row.id, schoolId, snapshot: row as unknown as Record<string, unknown>,
        submittedBy: userId, decidedBy: userId, decision: "edited" as const,
      })),
    );
    return "ok" as const;
  });
}

/** Publishes the draft and its series in one transaction: all of it, or none. */
export function publishEventSeries(
  schoolId: string, userId: string, eventId: string, dates: string[], rule: WeeklyRule,
  expectedVersion?: number,
): Promise<{ seriesId: string; count: number } | null> {
  return withSchool(schoolId, async (tx) => {
    await publishInTx(tx, schoolId, eventId, userId, expectedVersion);
    return createSeriesInTx(tx, schoolId, userId, eventId, dates, rule);
  });
}

/** Ids of the school's event series that this staff member created. */
export async function seriesCreatedBy(schoolId: string, userId: string): Promise<Set<string>> {
  const rows = await withSchool(schoolId, (tx) =>
    tx.select({ id: eventSeries.id }).from(eventSeries).where(eq(eventSeries.createdBy, userId)),
  );
  return new Set(rows.map((row) => row.id));
}
