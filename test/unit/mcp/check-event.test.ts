import { describe, expect, it } from "vitest";
import { checkEvent, type EventOptions, type Problem } from "@/lib/mcp/check-event";
import { AGENT_EVENT_JSON_SCHEMA, AgentEventSchema, type AgentEvent } from "@/lib/mcp/event-input";

const TRIP = { id: "11111111-1111-4111-8111-111111111111", key: "trip", labelHe: "טיול", labelEn: "Trip" };
const options: EventOptions = { grades: [7, 8, 9, 10, 11, 12], eventTypes: [TRIP] };
const only8: EventOptions = { ...options, grades: [8] };
const valid: AgentEvent = {
  title: "טיול שנתי",
  startDate: "2027-03-09",
  startTime: "08:00",
  endTime: "12:00",
  eventTypeKey: "trip",
  grades: [8],
};

type Result = ReturnType<typeof checkEvent>;
const problems = (result: Result): Problem[] => (result.ok ? [] : result.problems);
const fields = (result: Result) => problems(result).map((p) => p.field);
const reason = (result: Result, field: string) => problems(result).find((p) => p.field === field)?.reason;
function payload(input: AgentEvent) {
  const result = checkEvent(input, options);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.payload;
}

describe("the general event type", () => {
  const GENERAL = { id: "22222222-2222-4222-8222-222222222222", key: "general", labelHe: "כללי", labelEn: "General" };
  const withGeneral: EventOptions = { ...options, eventTypes: [TRIP, GENERAL] };
  const general: AgentEvent = { ...valid, eventTypeKey: "general" };

  it("is asked about until the teacher has chosen it", () => {
    const result = checkEvent(general, withGeneral);
    expect(reason(result, "eventTypeKey")).toBe("not_confirmed");
    expect(problems(result)[0].ask).toContain("טיול (trip)");
    expect(checkEvent({ ...general, generalTypeConfirmed: false }, withGeneral).ok).toBe(false);
  });

  it("is accepted once the teacher chose it", () => {
    expect(checkEvent({ ...general, generalTypeConfirmed: true }, withGeneral).ok).toBe(true);
  });

  it("is not asked about when it is the only type the teacher may use", () => {
    expect(checkEvent(general, { ...options, eventTypes: [GENERAL] }).ok).toBe(true);
  });

  it("leaves other types alone", () => {
    expect(checkEvent(valid, withGeneral).ok).toBe(true);
  });
});

describe("checkEvent", () => {
  it("accepts a complete timed event", () => {
    expect(payload(valid)).toMatchObject({
      title: "טיול שנתי",
      startAt: "2027-03-09T08:00:00+02:00",
      endAt: "2027-03-09T12:00:00+02:00",
      allDay: false,
      eventTypeId: TRIP.id,
      grades: [8],
    });
  });

  it("uses Israel's summer clock for a summer date", () => {
    expect(payload({ ...valid, startDate: "2027-05-04" }).startAt).toBe("2027-05-04T08:00:00+03:00");
  });

  it("asks for every required detail when nothing was given", () => {
    expect(fields(checkEvent({}, options))).toEqual(["title", "startDate", "allDay", "eventTypeKey", "grades"]);
  });

  it.each<[string, Partial<AgentEvent>, string, Problem["reason"]]>([
    ["no end time", { endTime: undefined }, "endTime", "missing"],
    ["no start time", { startTime: undefined }, "startTime", "missing"],
    ["a blank title", { title: "  " }, "title", "missing"],
    ["a title over 120 characters", { title: "א".repeat(121) }, "title", "invalid"],
    ["a date without a year", { startDate: "12/3" }, "startDate", "invalid"],
    ["a date that does not exist", { startDate: "2027-02-30" }, "startDate", "invalid"],
    ["an end time before the start", { endTime: "07:00" }, "endTime", "invalid"],
    ["a time that does not exist", { startTime: "25:00" }, "startTime", "invalid"],
    ["an end date before the start", { endDate: "2027-03-08" }, "endDate", "invalid"],
    ["several days with hours", { endDate: "2027-03-10" }, "allDay", "invalid"],
    ["all day together with hours", { allDay: true }, "allDay", "invalid"],
    ["an unknown event type", { eventTypeKey: "nope" }, "eventTypeKey", "invalid"],
    ["no grades", { grades: [] }, "grades", "missing"],
    ["a grade the school does not have", { grades: [8, 13] }, "grades", "invalid"],
    ["a responsible name that is too long", { responsible: "x".repeat(81) }, "responsible", "invalid"],
    ["a description that is too long", { description: "x".repeat(2001) }, "description", "invalid"],
  ])("reports only %s", (_name, change, field, expected) => {
    const result = checkEvent({ ...valid, ...change }, options);
    expect(fields(result)).toEqual([field]);
    expect(reason(result, field)).toBe(expected);
  });

  it("refuses a grade this teacher may not use instead of dropping it", () => {
    expect(reason(checkEvent({ ...valid, grades: [8, 12] }, only8), "grades")).toBe("not_allowed");
  });

  it("accepts an all-day event over several days", () => {
    const event = { ...valid, startTime: undefined, endTime: undefined, allDay: true, endDate: "2027-03-10" };
    expect(payload(event)).toMatchObject({
      allDay: true,
      startAt: "2027-03-09T00:00:00+02:00",
      endAt: "2027-03-10T23:59:59+02:00",
    });
  });

  it("stores the responsible person where the form keeps it", () => {
    expect(payload({ ...valid, responsible: "דנה" }).location).toBe("דנה");
  });
});

describe("agent input schema", () => {
  it("describes exactly the fields the validator accepts", () => {
    const sample = {
      draftId: TRIP.id, title: "x", startDate: "x", endDate: "x", allDay: true, startTime: "x", endTime: "x",
      eventTypeKey: "x", generalTypeConfirmed: true, grades: [], description: "x", responsible: "x",
    };
    expect(AgentEventSchema.parse(sample)).toEqual(sample);
    expect(Object.keys(AGENT_EVENT_JSON_SCHEMA.properties as object).sort()).toEqual(Object.keys(sample).sort());
  });

  it("rejects fields it does not know", () => {
    expect(AgentEventSchema.safeParse({ ...valid, status: "approved" }).success).toBe(false);
  });
});
