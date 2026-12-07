import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { staffUsers } from "@/lib/db/schema";
import { roomBookings, roomSlotReleases, roomWeeklySlots, rooms } from "@/lib/db/schema-rooms";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { buildDay, type DayFilter, type DayInput, type DayView } from "./day";
import { dayOfDate, readWeek, type Tx } from "./week";

export type { Cell, DayFilter, DayView } from "./day";

/** The active year's weekly slots on the date's weekday, each with whether it was freed that date. */
async function readSlots(
  tx: Tx,
  yearId: string | null,
  date: string,
): Promise<{ slots: DayInput["slots"]; releasedSlotIds: string[] }> {
  if (!yearId) return { slots: [], releasedSlotIds: [] };
  const rows = await tx
    .select({
      id: roomWeeklySlots.id,
      roomId: roomWeeklySlots.roomId,
      period: roomWeeklySlots.period,
      label: roomWeeklySlots.label,
      staffName: staffUsers.fullName,
      released: roomSlotReleases.date,
    })
    .from(roomWeeklySlots)
    .leftJoin(staffUsers, eq(staffUsers.id, roomWeeklySlots.staffUserId))
    .leftJoin(roomSlotReleases, and(eq(roomSlotReleases.slotId, roomWeeklySlots.id), eq(roomSlotReleases.date, date)))
    .where(and(eq(roomWeeklySlots.academicYearId, yearId), eq(roomWeeklySlots.day, dayOfDate(date))));
  return {
    slots: rows.map((row) => ({
      id: row.id,
      roomId: row.roomId,
      period: row.period,
      label: row.label,
      staffName: row.staffName ?? null,
    })),
    releasedSlotIds: rows.filter((row) => row.released !== null).map((row) => row.id),
  };
}

async function readBookings(tx: Tx, date: string): Promise<DayInput["bookings"]> {
  const rows = await tx
    .select({
      roomId: roomBookings.roomId,
      groupId: roomBookings.groupId,
      seriesId: roomBookings.seriesId,
      period: roomBookings.period,
      staffUserId: roomBookings.staffUserId,
      staffName: staffUsers.fullName,
      note: roomBookings.note,
    })
    .from(roomBookings)
    .innerJoin(staffUsers, eq(staffUsers.id, roomBookings.staffUserId))
    .where(and(eq(roomBookings.date, date), isNull(roomBookings.canceledAt)));
  return rows.map((row) => ({ ...row, canceled: false }));
}

/** Every active room's state in each period of `date`, filtered; `me` marks the caller's bookings. */
export async function getDay(schoolId: string, date: string, filter: DayFilter, me: string): Promise<DayView> {
  const yearId = await getActiveAcademicYearId(schoolId);
  const input = await withSchool(schoolId, async (tx): Promise<DayInput> => {
    const week = await readWeek(tx, schoolId);
    const roomRows = await tx
      .select({ id: rooms.id, name: rooms.name, sortOrder: rooms.sortOrder })
      .from(rooms)
      .where(isNull(rooms.archivedAt));
    const { slots, releasedSlotIds } = await readSlots(tx, yearId, date);
    const bookings = await readBookings(tx, date);
    return { date, week, rooms: roomRows, slots, releasedSlotIds, bookings };
  });
  const now = new Date();
  return buildDay(input, filter, me, { date: jerusalemDateString(now), time: jerusalemTimeString(now) });
}
