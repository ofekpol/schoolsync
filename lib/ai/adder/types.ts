/** What the surrounding calendar says about a prepared event. */
export type AdderWarning =
  | { code: "duplicate"; eventId: string; title: string; date: string }
  | {
      code: "overlap";
      eventId: string;
      title: string;
      grades: number[];
      startAt: string;
      endAt: string;
    };

/** An event before it is saved: normalized fields, null where something is still missing. */
export interface CandidateEvent {
  clientId: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean | null;
  grades: number[];
  eventTypeId: string | null;
  location: string;
  description: string;
}
