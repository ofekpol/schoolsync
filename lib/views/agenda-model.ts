export interface AgendaItem {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  description: string | null;
  location: string | null;
  eventTypeId?: string;
  eventTypeKey: string;
  eventTypeLabelHe: string;
  eventTypeColor: string;
  eventTypeGlyph: string;
  grades: number[];
  status?: "approved" | "canceled";
  isCanceled?: boolean;
  isUpdated?: boolean;
  /** Row edit stamp + version; feed the iCal change signals. */
  updatedAt?: Date;
  version?: number;
  /** Set when the event is one occurrence of a weekly series (migration 0032). */
  seriesId?: string | null;
}
