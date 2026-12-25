import { z } from "zod";

/**
 * What an agent may send to `prepare_event`. Every field is optional and dates and times are
 * plain strings, so a gap or a bad format becomes a question for the teacher (`checkEvent`)
 * and not a protocol error.
 */
export const AgentEventSchema = z
  .object({
    draftId: z.string().uuid(),
    title: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    allDay: z.boolean(),
    startTime: z.string(),
    endTime: z.string(),
    eventTypeKey: z.string(),
    grades: z.array(z.number().int()),
    description: z.string(),
    responsible: z.string(),
  })
  .partial()
  .strict();

export type AgentEvent = z.infer<typeof AgentEventSchema>;

/** The same fields for the tool listing: the MCP package cannot read our Zod 3 schemas. */
export const AGENT_EVENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    draftId: {
      type: "string",
      format: "uuid",
      description: "Only to correct a draft you already prepared: the draftId it returned. Send all the event's details again.",
    },
    title: { type: "string", description: "Event title in the teacher's words, up to 120 characters." },
    startDate: { type: "string", description: "YYYY-MM-DD. The year must be clear from what the teacher said." },
    endDate: { type: "string", description: "YYYY-MM-DD, only when the event lasts more than one day." },
    allDay: { type: "boolean", description: "true only when the teacher said it lasts the whole day." },
    startTime: { type: "string", description: "HH:MM, 24-hour clock, Israel time." },
    endTime: { type: "string", description: "HH:MM, 24-hour clock, Israel time. Ask when the teacher did not say." },
    eventTypeKey: { type: "string", description: "The key of an event type from get_event_options." },
    grades: {
      type: "array",
      items: { type: "integer" },
      description: "Grade numbers from get_event_options: 7 is ז, 8 is ח, 9 is ט, 10 is י, 11 is יא, 12 is יב.",
    },
    description: { type: "string", description: "Extra details, including the place. Up to 2000 characters." },
    responsible: { type: "string", description: "Name of the person responsible for the event." },
  },
} satisfies Record<string, unknown>;
