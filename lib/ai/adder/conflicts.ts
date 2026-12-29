import "server-only";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { eventGrades, events } from "@/lib/db/schema";
import { jerusalemDateString } from "@/lib/datetime";
import { candidateTimeRange } from "./complete";
import type { AdderWarning, CandidateEvent } from "./types";

interface ExistingEvent {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  grades: number[];
}

export interface DraftConflict extends ExistingEvent {
  kind: "duplicate" | "overlap";
  isDraft: boolean;
}

interface Window {
  clientId: string;
  title: string;
  date: string;
  /** Instant range; null while times are incomplete (duplicate check only). */
  range: { start: Date; end: Date } | null;
  grades: number[];
}

/** Title identity for duplicate detection: trimmed, case-folded, single spaces. */
function titleKey(title: string): string {
  return title.trim().toLocaleLowerCase("he").replace(/\s+/g, " ");
}

function toWindows(candidates: CandidateEvent[]): Window[] {
  return candidates.flatMap((c) => {
    if (!c.startDate) return [];
    const r = candidateTimeRange(c);
    const range = r ? { start: new Date(r.startAt), end: new Date(r.endAt) } : null;
    return [{ clientId: c.clientId, title: c.title, date: c.startDate, range, grades: c.grades }];
  });
}

/** Bounds covering every window: its time range, or its whole Jerusalem day. */
function windowBounds(w: Window): [number, number] {
  if (w.range) return [w.range.start.getTime(), w.range.end.getTime()];
  const dayStart = Date.parse(`${w.date}T00:00:00Z`);
  return [dayStart, dayStart + 24 * 60 * 60 * 1000];
}

async function loadExisting(schoolId: string, from: Date, to: Date): Promise<ExistingEvent[]> {
  return withSchool(schoolId, async (tx) => {
    const rows = await tx
      .select({ id: events.id, title: events.title, startAt: events.startAt, endAt: events.endAt, allDay: events.allDay })
      .from(events)
      .where(
        and(
          eq(events.schoolId, schoolId),
          eq(events.status, "approved"),
          isNull(events.deletedAt),
          lte(events.startAt, to),
          gte(events.endAt, from),
        ),
      );
    if (rows.length === 0) return [];
    const gradeRows = await tx
      .select({ eventId: eventGrades.eventId, grade: eventGrades.grade })
      .from(eventGrades)
      .where(inArray(eventGrades.eventId, rows.map((r) => r.id)));
    return rows.map((r) => ({
      ...r,
      grades: gradeRows.filter((g) => g.eventId === r.id).map((g) => g.grade).sort((a, b) => a - b),
    }));
  });
}

async function loadAround(schoolId: string, windows: Window[]): Promise<ExistingEvent[]> {
  // Widen by a day so same-date duplicates at other times are found too.
  const day = 24 * 60 * 60 * 1000;
  const bounds = windows.map(windowBounds);
  const from = new Date(Math.min(...bounds.map(([start]) => start)) - day);
  const to = new Date(Math.max(...bounds.map(([, end]) => end)) + day);
  return loadExisting(schoolId, from, to);
}

function conflictKind(w: Window, e: ExistingEvent): DraftConflict["kind"] | null {
  if (titleKey(e.title) === titleKey(w.title) && jerusalemDateString(e.startAt) === w.date) return "duplicate";
  const intersects = w.range !== null && w.range.start < e.endAt && w.range.end > e.startAt;
  return intersects && e.grades.some((g) => w.grades.includes(g)) ? "overlap" : null;
}

function warningsFor(w: Window, existing: ExistingEvent[]): AdderWarning[] {
  return existing.flatMap((e): AdderWarning[] => {
    const code = conflictKind(w, e);
    if (code === "duplicate") return [{ code, eventId: e.id, title: e.title, date: w.date }];
    if (code !== "overlap") return [];
    const [startAt, endAt] = [e.startAt.toISOString(), e.endAt.toISOString()];
    return [{ code, eventId: e.id, title: e.title, grades: e.grades, startAt, endAt }];
  });
}

/**
 * Duplicate and overlap warnings per candidate (keyed by clientId), against
 * the school's approved, non-deleted events. Candidates without a date are
 * skipped; without full times they get the duplicate check only.
 */
export async function findConflicts(
  schoolId: string,
  candidates: CandidateEvent[],
): Promise<Map<string, AdderWarning[]>> {
  const result = new Map<string, AdderWarning[]>();
  const windows = toWindows(candidates);
  if (windows.length === 0) return result;
  const existing = await loadAround(schoolId, windows);
  for (const w of windows) {
    const warnings = warningsFor(w, existing);
    if (warnings.length > 0) result.set(w.clientId, warnings);
  }
  return result;
}

/** Conflicts per complete draft (keyed by id), against published events and the other drafts in the list. */
export async function findDraftConflicts(
  schoolId: string,
  drafts: ExistingEvent[],
): Promise<Map<string, DraftConflict[]>> {
  if (drafts.length === 0) return new Map();
  const windows = drafts.map((draft): Window => ({
    clientId: draft.id,
    title: draft.title,
    date: jerusalemDateString(draft.startAt),
    range: { start: draft.startAt, end: draft.endAt },
    grades: draft.grades,
  }));
  const published = await loadAround(schoolId, windows);
  const others = [
    ...published.map((event) => ({ ...event, isDraft: false })),
    ...drafts.map((draft) => ({ ...draft, isDraft: true })),
  ];
  return new Map(
    windows.map((w) => [
      w.clientId,
      others.flatMap((other): DraftConflict[] => {
        const kind = other.id === w.clientId ? null : conflictKind(w, other);
        return kind ? [{ ...other, kind }] : [];
      }),
    ]),
  );
}
