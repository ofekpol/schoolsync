import type { AgendaItem } from "@/lib/views/agenda-model";

export interface PublicViewerEvent extends Omit<AgendaItem, "startAt" | "endAt"> {
  startAt: string;
  endAt: string;
  eventTypeId: string;
}

export function shouldRefreshPublicEvents(
  currentSignature: string,
  nextSignature: string,
): boolean {
  return currentSignature !== nextSignature;
}

export function shouldPollPublicViewer(isDocumentVisible: boolean): boolean {
  return isDocumentVisible;
}

export function toPublicEventPayload(
  event: Omit<AgendaItem, "startAt" | "endAt"> & { startAt: Date | string; endAt: Date | string },
): PublicViewerEvent {
  return {
    ...event,
    eventTypeId: event.eventTypeId ?? "",
    startAt: toIso(event.startAt),
    endAt: toIso(event.endAt),
    grades: sortNumbers(event.grades),
    status: event.status ?? "approved",
    isCanceled: event.isCanceled === true,
    isUpdated: event.isUpdated === true,
  };
}

function sortNumbers(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a, b) => a - b);
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
