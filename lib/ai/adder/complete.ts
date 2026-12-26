import { buildEventTimeRange, type EventTimeRange } from "@/lib/events/date-range";
import type { EventQuickPublishInput } from "@/lib/validations/events";
import type { CandidateEvent } from "./types";
import { hasValidTimes } from "./fields";

/** Rules for whether a prepared event can be published. */

function timesOk(c: CandidateEvent): boolean {
  return hasValidTimes(c.allDay, c.startTime, c.endTime, c.endDate !== null && c.endDate !== c.startDate);
}

/** The candidate's instant range, or null while date/times are incomplete. */
export function candidateTimeRange(c: CandidateEvent): EventTimeRange | null {
  if (!c.startDate || !timesOk(c)) return null;
  return buildEventTimeRange({
    startDate: c.startDate,
    endDate: c.endDate ?? undefined,
    allDay: c.allDay === true,
    startTime: c.startTime ?? "00:00",
    endTime: c.endTime ?? "23:59",
  });
}

export function isCandidateComplete(c: CandidateEvent, allowedGrades: number[]): boolean {
  return (
    c.title.trim().length > 0 &&
    c.eventTypeId !== null &&
    c.grades.some((g) => allowedGrades.includes(g)) &&
    candidateTimeRange(c) !== null
  );
}

/** The candidate as the event routes take it. Out-of-scope grades are dropped. */
export function toPublishPayload(c: CandidateEvent, allowedGrades: number[]): EventQuickPublishInput {
  const range = candidateTimeRange(c);
  if (!range || !isCandidateComplete(c, allowedGrades) || !c.eventTypeId) {
    throw new Error("incomplete_candidate");
  }
  return {
    title: c.title.trim(),
    startAt: range.startAt,
    endAt: range.endAt,
    allDay: c.allDay === true,
    eventTypeId: c.eventTypeId,
    grades: c.grades.filter((g) => allowedGrades.includes(g)),
    ...(c.location.trim() ? { location: c.location.trim() } : {}),
    ...(c.description.trim() ? { description: c.description.trim() } : {}),
  };
}
