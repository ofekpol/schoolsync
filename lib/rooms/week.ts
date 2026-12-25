import "server-only";
import { and, asc, eq, gte, isNull, ne, notInArray, or, type SQL } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { roomBookings, roomWeeklySlots, rooms, roomsWeek } from "@/lib/db/schema-rooms";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { RoomsError, type PeriodBlocker } from "./errors";
import { MAX_PERIODS_PER_DAY, dayOfDate, periodOf, type Week } from "./week-schema";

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

/** Today's periods that have already ended. */
async function overPeriodsToday(tx: Tx, schoolId: string, now: Date): Promise<number[]> {
  const week = await readWeek(tx, schoolId);
  if (!week) return [];
  const today = jerusalemDateString(now);
  const time = jerusalemTimeString(now);
  return Array.from({ length: MAX_PERIODS_PER_DAY }, (_, i) => i + 1).filter((period) => {
    const times = periodOf(week, today, period);
    return times !== null && time >= times.end;
  });
}

/** Matches active bookings that have not happened yet: from today on, minus today's ended periods. */
export async function upcomingBookings(tx: Tx, schoolId: string, now: Date): Promise<SQL | undefined> {
  const today = jerusalemDateString(now);
  const over = await overPeriodsToday(tx, schoolId, now);
  const notOver = over.length === 0 ? undefined : or(ne(roomBookings.date, today), notInArray(roomBookings.period, over));
  return and(isNull(roomBookings.canceledAt), gte(roomBookings.date, today), notOver);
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
    if (blockers.length > 0) throw new RoomsError("period_in_use", {
      blockers: blockers.slice(0, MAX_BLOCKERS),
      more: Math.max(0, blockers.length - MAX_BLOCKERS),
    });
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
        .select({ day: roomWeeklySlots.day, period: roomWeeklySlots.period, roomId: rooms.id, room: rooms.name, label: roomWeeklySlots.label })
        .from(roomWeeklySlots)
        .innerJoin(rooms, eq(rooms.id, roomWeeklySlots.roomId))
        .where(eq(roomWeeklySlots.academicYearId, yearId))
        .orderBy(asc(roomWeeklySlots.day), asc(roomWeeklySlots.period))
    : [];
  const bookings = await tx
    .selectDistinct({ date: roomBookings.date, period: roomBookings.period, roomId: rooms.id, room: rooms.name })
    .from(roomBookings)
    .innerJoin(rooms, eq(rooms.id, roomBookings.roomId))
    .where(and(gte(roomBookings.date, today), isNull(roomBookings.canceledAt)))
    .orderBy(asc(roomBookings.date), asc(roomBookings.period));
  return [...slots, ...bookings.map((b) => ({ day: dayOfDate(b.date), period: b.period, roomId: b.roomId, room: b.room, date: b.date }))];
}
