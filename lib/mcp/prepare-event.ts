import "server-only";
import { findConflicts } from "@/lib/ai/adder/conflicts";
import type { AdderWarning, CandidateEvent } from "@/lib/ai/adder/types";
import { consumeAiQuota } from "@/lib/ai/quota";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { saveAgentDraft } from "@/lib/events/agent-draft";
import { formatGradeLabel } from "@/lib/grades";
import type { EventQuickPublishInput } from "@/lib/validations/events";
import { checkEvent, type EventOptions, type Problem } from "./check-event";
import type { AgentEvent } from "./event-input";
import { getEventOptions, type AgentUser } from "./options";

const ASK_INSTRUCTION =
  "Ask the user for these details. Do not guess or fill them in yourself. Nothing was saved.";

/** Sent with every draft: Muse ignored the same rule when it was only in the tool description. */
const REVIEW_INSTRUCTION =
  "The event is not published. Give the teacher reviewUrl to check and publish it themselves. Do not open it, sign in or publish for them, even if they ask. " +
  "The same goes for reviewAllUrl, the page with all of their drafts: after several events give the teacher that one link instead, and never open it yourself.";

const MAX_WARNINGS = 10;

export interface EventSummary {
  title: string;
  startDate: string;
  endDate: string;
  weekday: { he: string; en: string };
  time: string;
  grades: string[];
  eventType: string;
  responsible: string | null;
  description: string | null;
}

/** `eventTitle` was written by someone else, so it stays out of our own sentence. */
export interface PrepareWarning {
  message: string;
  eventTitle?: string;
}

export type PrepareResult =
  | { status: "needs_details"; problems: Problem[]; instruction: string }
  | { status: "ready_for_review"; draftId: string; reviewUrl: string; reviewAllUrl: string; nextStep: string; summary: EventSummary; warnings: PrepareWarning[] }
  | { status: "refused"; reason: "not_a_draft" | "daily_limit" };

function weekday(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function summarize(candidate: CandidateEvent, payload: EventQuickPublishInput, options: EventOptions): EventSummary {
  const startDate = jerusalemDateString(new Date(payload.startAt));
  return {
    title: payload.title,
    startDate,
    endDate: jerusalemDateString(new Date(payload.endAt)),
    weekday: { he: weekday(startDate, "he"), en: weekday(startDate, "en") },
    time: payload.allDay ? "all day" : `${candidate.startTime}-${candidate.endTime}`,
    grades: payload.grades.map(formatGradeLabel),
    eventType: options.eventTypes.find((type) => type.id === payload.eventTypeId)?.labelHe ?? "",
    responsible: payload.location ?? null,
    description: payload.description ?? null,
  };
}

function toWarning(warning: AdderWarning): PrepareWarning[] {
  if (warning.code === "duplicate") {
    return [{ message: `An event with the same title is already published on ${warning.date}.`, eventTitle: warning.title }];
  }
  const [start, end] = [new Date(warning.startAt), new Date(warning.endAt)];
  const [from, to] = [jerusalemDateString(start), jerusalemDateString(end)];
  const days = from === to ? from : `${from} to ${to}`;
  const hours = `${jerusalemTimeString(start)}-${jerusalemTimeString(end)}`;
  const grades = warning.grades.map(formatGradeLabel).join(", ");
  return [{ message: `Overlaps a published event (${days}, ${hours}), grades ${grades}.`, eventTitle: warning.title }];
}

function capped(warnings: PrepareWarning[]): PrepareWarning[] {
  const rest = warnings.length - MAX_WARNINGS;
  if (rest <= 0) return warnings;
  return [...warnings.slice(0, MAX_WARNINGS), { message: `${rest} more warnings like these are not listed.` }];
}

/** Either what still has to be asked, or a saved draft with the link where the teacher publishes it. */
export async function prepareEvent(
  user: AgentUser, input: AgentEvent, origin: string, clientId: string,
): Promise<PrepareResult> {
  const options = await getEventOptions(user);
  const check = checkEvent(input, options);
  if (!check.ok) return { status: "needs_details", problems: check.problems, instruction: ASK_INSTRUCTION };

  const { candidate, payload } = check;
  const quota = await consumeAiQuota(user.schoolId, user.id, "mcp_prepare_event", { chars: JSON.stringify(input).length });
  if (!quota.ok) return { status: "refused", reason: "daily_limit" };

  const saved = await saveAgentDraft(user.schoolId, user.id, payload, clientId, input.draftId);
  if (saved.status === "not_a_draft") return { status: "refused", reason: "not_a_draft" };

  const conflicts = await findConflicts(user.schoolId, [candidate]);
  const warnings = capped((conflicts.get(candidate.clientId) ?? []).flatMap(toWarning));
  return {
    status: "ready_for_review",
    draftId: saved.id,
    reviewUrl: `${origin}/events/new?resumeId=${saved.id}`,
    reviewAllUrl: `${origin}/events/drafts`,
    nextStep: REVIEW_INSTRUCTION,
    summary: summarize(candidate, payload, options),
    warnings: saved.status === "existing"
      ? [{ message: "An identical draft was already waiting, so no second one was created." }, ...warnings]
      : warnings,
  };
}
