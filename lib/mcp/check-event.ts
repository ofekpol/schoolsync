import { toPublishPayload } from "@/lib/ai/adder/complete";
import { ALL_GRADES, normalizeTime, toIsoDate } from "@/lib/ai/adder/fields";
import type { CandidateEvent } from "@/lib/ai/adder/types";
import type { EventQuickPublishInput } from "@/lib/validations/events";
import type { AgentEvent } from "./event-input";

const MAX_TITLE = 120;
/** The event form's own limit for this field. */
const MAX_RESPONSIBLE = 80;
const MAX_DESCRIPTION = 2000;
/** The catch-all type agents pick on their own instead of asking (lib/db/provision.ts). */
const GENERAL_TYPE_KEY = "general";

export type Problem = {
  field: keyof AgentEvent;
  reason: "missing" | "invalid" | "not_allowed" | "not_confirmed";
  /** What the agent should ask the teacher. */
  ask: string;
};

export interface EventOptions {
  grades: number[];
  eventTypes: { id: string; key: string; labelHe: string; labelEn: string }[];
}

export type CheckResult =
  | { ok: false; problems: Problem[] }
  | { ok: true; candidate: CandidateEvent; payload: EventQuickPublishInput };

/** True for "YYYY-MM-DD" naming a day that exists. */
function isDate(value: string): boolean {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match !== null && toIsoDate(Number(match[3]), Number(match[2]), Number(match[1])) === value;
}

function textProblems(input: AgentEvent): Problem[] {
  const out: Problem[] = [];
  const title = input.title?.trim() ?? "";
  if (!title) out.push({ field: "title", reason: "missing", ask: "What is the event called?" });
  if (title.length > MAX_TITLE) {
    out.push({ field: "title", reason: "invalid", ask: `What shorter title (up to ${MAX_TITLE} characters) should it have?` });
  }
  if ((input.responsible?.trim().length ?? 0) > MAX_RESPONSIBLE) {
    out.push({ field: "responsible", reason: "invalid", ask: `Who is responsible (up to ${MAX_RESPONSIBLE} characters)?` });
  }
  if ((input.description?.trim().length ?? 0) > MAX_DESCRIPTION) {
    out.push({ field: "description", reason: "invalid", ask: `What shorter description (up to ${MAX_DESCRIPTION} characters) should it have?` });
  }
  return out;
}

function dateProblems({ startDate, endDate }: AgentEvent): Problem[] {
  if (!startDate) return [{ field: "startDate", reason: "missing", ask: "On which date, including the year?" }];
  if (!isDate(startDate)) {
    return [{ field: "startDate", reason: "invalid", ask: "On which exact date (day, month and year)?" }];
  }
  if (endDate && (!isDate(endDate) || endDate < startDate)) {
    return [{ field: "endDate", reason: "invalid", ask: "On which date does it end? It cannot end before it starts." }];
  }
  return [];
}

function timeProblems(input: AgentEvent): Problem[] {
  const { allDay, startTime, endTime, startDate, endDate } = input;
  if (allDay) {
    if (!startTime && !endTime) return [];
    return [{ field: "allDay", reason: "invalid", ask: "Is it an all-day event, or only between certain hours?" }];
  }
  if (startDate && endDate && endDate > startDate) {
    return [{ field: "allDay", reason: "invalid", ask: "An event over several days must be all-day. Is that right, or is it on one day only?" }];
  }
  if (!startTime && !endTime) {
    return [{ field: "allDay", reason: "missing", ask: "Is it an all-day event? If not, when does it start and end?" }];
  }
  const out: Problem[] = [];
  const start = normalizeTime(startTime ?? null);
  const end = normalizeTime(endTime ?? null);
  if (!start) out.push({ field: "startTime", reason: startTime ? "invalid" : "missing", ask: "At what time does it start?" });
  if (!end) out.push({ field: "endTime", reason: endTime ? "invalid" : "missing", ask: "At what time does it end?" });
  if (start && end && end <= start) {
    out.push({ field: "endTime", reason: "invalid", ask: "At what time does it end? It must be after the start time." });
  }
  return out;
}

function typeProblems({ eventTypeKey, generalTypeConfirmed }: AgentEvent, { eventTypes }: EventOptions): Problem[] {
  const names = eventTypes.map((type) => `${type.labelHe} (${type.key})`).join(", ");
  if (eventTypes.some((type) => type.key === eventTypeKey)) {
    if (eventTypeKey !== GENERAL_TYPE_KEY || generalTypeConfirmed || eventTypes.length === 1) return [];
    return [{
      field: "eventTypeKey",
      reason: "not_confirmed",
      ask: `Which type of event is it, or is the general type right? Options: ${names}`,
    }];
  }
  return [{ field: "eventTypeKey", reason: eventTypeKey ? "invalid" : "missing", ask: `Which type of event is it? Options: ${names}` }];
}

function gradeProblems({ grades = [] }: AgentEvent, options: EventOptions): Problem[] {
  if (grades.length === 0) return [{ field: "grades", reason: "missing", ask: "Which grades is it for?" }];
  if (grades.some((grade) => !ALL_GRADES.includes(grade))) {
    return [{ field: "grades", reason: "invalid", ask: "Which grades is it for? The school has grades 7 to 12." }];
  }
  const refused = grades.filter((grade) => !options.grades.includes(grade));
  if (refused.length === 0) return [];
  return [{
    field: "grades",
    reason: "not_allowed",
    ask: `This teacher may not create events for grades ${refused.join(", ")}, only for ${options.grades.join(", ")}. Which of those should it be for?`,
  }];
}

function toCandidate(input: AgentEvent, options: EventOptions): CandidateEvent {
  return {
    clientId: "agent",
    title: input.title?.trim() ?? "",
    startDate: input.startDate ?? null,
    endDate: input.endDate || null,
    startTime: normalizeTime(input.startTime ?? null),
    endTime: normalizeTime(input.endTime ?? null),
    allDay: input.allDay === true,
    grades: [...new Set(input.grades)].sort((a, b) => a - b),
    eventTypeId: options.eventTypes.find((type) => type.key === input.eventTypeKey)?.id ?? null,
    location: input.responsible?.trim() ?? "",
    description: input.description?.trim() ?? "",
  };
}

/** Either everything that still has to be asked, or the event ready to save. Never fills a gap. */
export function checkEvent(input: AgentEvent, options: EventOptions): CheckResult {
  const problems = [
    ...textProblems(input),
    ...dateProblems(input),
    ...timeProblems(input),
    ...typeProblems(input, options),
    ...gradeProblems(input, options),
  ];
  if (problems.length > 0) return { ok: false, problems };
  const candidate = toCandidate(input, options);
  return { ok: true, candidate, payload: toPublishPayload(candidate, options.grades) };
}
