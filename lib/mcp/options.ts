import "server-only";
import { jerusalemDateString } from "@/lib/datetime";
import type { StaffUserRecord } from "@/lib/db/staff";
import { getEditorAllowedGrades, listAllowedEventTypes } from "@/lib/events/queries";
import { SCHOOL_GRADES } from "@/lib/grades";
import type { EventOptions } from "./check-event";

/** A staff member an agent acts for. The school always comes from this row, never from the agent. */
export type AgentUser = StaffUserRecord & { schoolId: string };

/** Today's date in Israel, and the grades and event types this teacher may use. */
export async function getEventOptions(user: AgentUser): Promise<EventOptions & { today: string }> {
  const [grades, types] = await Promise.all([
    user.role === "admin" ? [...SCHOOL_GRADES] : getEditorAllowedGrades(user.schoolId, user.id),
    listAllowedEventTypes(user),
  ]);
  return {
    today: jerusalemDateString(new Date()),
    grades: [...grades].sort((a, b) => a - b),
    eventTypes: types.map(({ id, key, labelHe, labelEn }) => ({ id, key, labelHe, labelEn })),
  };
}
