import "server-only";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { roomBookings, roomWeeklySlots, rooms, roomsWeek } from "@/lib/db/schema-rooms";
import { jerusalemDateString } from "@/lib/datetime";
import { RoomsError, type PeriodBlocker } from "./errors";
import { dayOfDate, type Week } from "./week-schema";

export { WeekSchema, dayOfDate, periodOf, type Week } from "./week-schema";

export type Tx = Parameters<Parameters<typeof withSchool>[1]>[0];

export async function getWeek(schoolId: string): Promise<Week | null> {
  return withSchool(schoolId, (tx) => readWeek(tx, schoolId));
}

/**
 * The school's week inside an open transaction. `lock` takes a share lock so a concurrent
 * `saveWeek` cannot drop a period while a slot or booking is being written against it.
 */
export async function readWeek(tx: Tx, schoolId: string, lock = false): Promise<Week | null> {
  const query = tx.select({ week: roomsWeek.week }).from(roomsWeek).where(eq(roomsWeek.schoolId, schoolId));
  const [row] = lock ? await query.for("share") : await query;
  return row?.week ?? null;
}

/** Replaces the week; refuses (`period_in_use`) to drop a period a weekly slot or a future booking uses. */
export async function saveWeek(schoolId: string, week: Week): Promise<void> {
  const yearId = await getActiveAcademicYearId(schoolId);
  const today = jerusalemDateString(new Date());
  await withSchool(schoolId, async (tx) => {
    await tx.select({ id: roomsWeek.schoolId }).from(roomsWeek).where(eq(roomsWeek.schoolId, schoolId)).for("update");
    const used = await usedCells(tx, yearId, today);
    const has = (day: number, period: number) =>
      week.days.some((d) => d.day === day && d.periods.some((p) => p.period === period));
    const blockers = used.filter((cell) => !has(cell.day, cell.period));
    if (blockers.length > 0) throw new RoomsError("period_in_use", { blockers: blockers.slice(0, MAX_BLOCKERS) });
    await tx
      .insert(roomsWeek)
      .values({ schoolId, week })
      .onConflictDoUpdate({ target: roomsWeek.schoolId, set: { week, updatedAt: new Date() } });
  });
}

const MAX_BLOCKERS = 5;

/** Every weekly use this year and every future booking, by weekday and period, with its room. */
async function usedCells(tx: Tx, yearId: string | null, today: string): Promise<PeriodBlocker[]> {
  const slots = yearId
    ? await tx
        .select({ day: roomWeeklySlots.day, period: roomWeeklySlots.period, room: rooms.name, label: roomWeeklySlots.label })
        .from(roomWeeklySlots)
        .innerJoin(rooms, eq(rooms.id, roomWeeklySlots.roomId))
        .where(eq(roomWeeklySlots.academicYearId, yearId))
        .orderBy(asc(roomWeeklySlots.day), asc(roomWeeklySlots.period))
    : [];
  const bookings = await tx
    .selectDistinct({ date: roomBookings.date, period: roomBookings.period, room: rooms.name })
    .from(roomBookings)
    .innerJoin(rooms, eq(rooms.id, roomBookings.roomId))
    .where(and(gte(roomBookings.date, today), isNull(roomBookings.canceledAt)))
    .orderBy(asc(roomBookings.date), asc(roomBookings.period));
  return [...slots, ...bookings.map((b) => ({ day: dayOfDate(b.date), period: b.period, room: b.room, date: b.date }))];
}
