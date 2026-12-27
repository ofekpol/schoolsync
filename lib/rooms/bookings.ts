import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { academicYears } from "@/lib/db/schema";
import { roomBookings, roomSlotReleases, roomWeeklySlots, rooms } from "@/lib/db/schema-rooms";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import type { SchoolUser } from "./guard";
import { assertCanBook } from "./access-loss";
import { RoomsError, isUniqueViolation } from "./errors";
import { lockRoom } from "./rooms";
import { dayOfDate, periodOf, readWeek, type Tx, type Week } from "./week";

export interface BookingInput {
  roomId: string;
  date: string;
  periods: number[];
  note?: string | null;
}

export interface MyBooking {
  groupId: string;
  seriesId: string | null;
  roomId: string;
  roomName: string;
  date: string;
  periods: number[];
  note: string | null;
}

async function yearRange(tx: Tx, yearId: string): Promise<{ start: string; end: string }> {
  const [year] = await tx
    .select({ start: academicYears.startDate, end: academicYears.endDate })
    .from(academicYears)
    .where(eq(academicYears.id, yearId));
  if (!year) throw new RoomsError("no_active_year");
  return year;
}

/** Every period exists that day; none of today's is over (Asia/Jerusalem wall clock). */
function assertPeriods(week: Week, date: string, periods: number[], now: Date): void {
  const today = jerusalemDateString(now);
  const time = jerusalemTimeString(now);
  for (const period of periods) {
    const times = periodOf(week, date, period);
    if (!times) throw new RoomsError("not_in_week");
    if (date === today && time >= times.end) throw new RoomsError("period_over");
  }
}

/** A weekly slot occupies the period unless it was released for this date. */
async function assertNoWeeklySlot(tx: Tx, input: BookingInput, yearId: string): Promise<void> {
  const slots = await tx
    .select({ id: roomWeeklySlots.id, released: roomSlotReleases.date })
    .from(roomWeeklySlots)
    .leftJoin(
      roomSlotReleases,
      and(eq(roomSlotReleases.slotId, roomWeeklySlots.id), eq(roomSlotReleases.date, input.date)),
    )
    .where(
      and(
        eq(roomWeeklySlots.roomId, input.roomId),
        eq(roomWeeklySlots.academicYearId, yearId),
        eq(roomWeeklySlots.day, dayOfDate(input.date)),
        inArray(roomWeeklySlots.period, input.periods),
      ),
    );
  if (slots.some((slot) => slot.released === null)) throw new RoomsError("slot_taken");
}

async function assertNotBooked(tx: Tx, input: BookingInput): Promise<void> {
  const [taken] = await tx
    .select({ id: roomBookings.id })
    .from(roomBookings)
    .where(
      and(
        eq(roomBookings.roomId, input.roomId),
        eq(roomBookings.date, input.date),
        inArray(roomBookings.period, input.periods),
        isNull(roomBookings.canceledAt),
      ),
    )
    .limit(1);
  if (taken) throw new RoomsError("slot_taken");
}

/** Books consecutive periods of one room on one date, all or nothing. Null when the room is unknown. */
export async function bookRoom(user: SchoolUser, input: BookingInput): Promise<{ groupId: string } | null> {
  const now = new Date();
  const yearId = await getActiveAcademicYearId(user.schoolId);
  if (!yearId) throw new RoomsError("no_active_year");
  try {
    return await withSchool(user.schoolId, async (tx) => {
      await assertCanBook(tx, user.schoolId, user.id);
      if (!(await lockRoom(tx, input.roomId))) return null;
      const year = await yearRange(tx, yearId);
      if (input.date < jerusalemDateString(now) || input.date < year.start || input.date > year.end) {
        throw new RoomsError("out_of_range");
      }
      const week = await readWeek(tx, user.schoolId, true);
      if (!week) throw new RoomsError("no_week");
      assertPeriods(week, input.date, input.periods, now);
      await assertNoWeeklySlot(tx, input, yearId);
      await assertNotBooked(tx, input);
      const groupId = randomUUID();
      const note = input.note?.trim() || null;
      await tx.insert(roomBookings).values(
        input.periods.map((period) => ({
          schoolId: user.schoolId, roomId: input.roomId, groupId, date: input.date, period, staffUserId: user.id, note,
        })),
      );
      return { groupId };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new RoomsError("slot_taken");
    throw e;
  }
}

/**
 * Changes one booking's periods and note on its own date; in a series, only that date. The rows are replaced
 * under the same group, stamped like a series edit so the date does not count as canceled on its own.
 * Its owner, or a room manager; false when unknown or canceled.
 */
export async function updateBooking(
  user: SchoolUser, groupId: string, change: Pick<BookingInput, "periods" | "note">, canManage: boolean,
): Promise<boolean> {
  const now = new Date();
  const yearId = await getActiveAcademicYearId(user.schoolId);
  if (!yearId) throw new RoomsError("no_active_year");
  const active = and(eq(roomBookings.groupId, groupId), isNull(roomBookings.canceledAt));
  try {
    return await withSchool(user.schoolId, async (tx) => {
      const [found] = await tx.select({ roomId: roomBookings.roomId }).from(roomBookings).where(active).limit(1);
      if (!found || !(await lockRoom(tx, found.roomId))) return false;
      // It may have been canceled or edited while this waited for the room.
      const [booking] = await tx.select().from(roomBookings).where(active).limit(1);
      if (!booking) return false;
      const { roomId, date, staffUserId, seriesId } = booking;
      if (!canManage && staffUserId !== user.id) throw new RoomsError("not_yours");
      await assertCanBook(tx, user.schoolId, staffUserId);
      if (date < jerusalemDateString(now)) throw new RoomsError("out_of_range");
      const week = await readWeek(tx, user.schoolId, true);
      if (!week) throw new RoomsError("no_week");
      assertPeriods(week, date, change.periods, now);
      await tx.update(roomBookings).set({ canceledAt: now, canceledBy: user.id }).where(active);
      const input = { roomId, date, ...change };
      await assertNoWeeklySlot(tx, input, yearId);
      await assertNotBooked(tx, input);
      const note = change.note?.trim() || null;
      await tx.insert(roomBookings).values(
        change.periods.map((period) => ({
          schoolId: user.schoolId, roomId, groupId, date, period, staffUserId, note, seriesId, createdAt: now,
        })),
      );
      return true;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new RoomsError("slot_taken");
    throw e;
  }
}

/** Cancels a booking group. Only its owner, or a room manager, may; false when unknown or already canceled. */
export function cancelBooking(user: SchoolUser, groupId: string, canManage: boolean): Promise<boolean> {
  return withSchool(user.schoolId, async (tx) => {
    const rows = await tx
      .select({ staffUserId: roomBookings.staffUserId, roomId: roomBookings.roomId })
      .from(roomBookings)
      .where(and(eq(roomBookings.groupId, groupId), isNull(roomBookings.canceledAt)));
    if (rows.length === 0) return false;
    if (!canManage && rows.some((row) => row.staffUserId !== user.id)) throw new RoomsError("not_yours");
    return (await cancelGroups(tx, rows, [groupId], user.id)) > 0;
  });
}

/**
 * Cancels many booking groups at once, all or nothing: every one must be the caller's unless they
 * manage rooms. Returns how many of the groups were still active (unknown or canceled ones are skipped).
 */
export function cancelBookings(user: SchoolUser, groupIds: string[], canManage: boolean): Promise<number> {
  return withSchool(user.schoolId, async (tx) => {
    const rows = await tx
      .select({ staffUserId: roomBookings.staffUserId, roomId: roomBookings.roomId })
      .from(roomBookings)
      .where(and(inArray(roomBookings.groupId, groupIds), isNull(roomBookings.canceledAt)));
    if (!canManage && rows.some((row) => row.staffUserId !== user.id)) throw new RoomsError("not_yours");
    return cancelGroups(tx, rows, groupIds, user.id);
  });
}

/**
 * Cancels the still-active groups and returns how many. Holds their rooms (always in the same order), so a
 * series edit under way finishes first: a booking it replaced is then not reported as canceled.
 */
async function cancelGroups(tx: Tx, rows: { roomId: string }[], groupIds: string[], actorId: string): Promise<number> {
  for (const roomId of [...new Set(rows.map((row) => row.roomId))].sort()) await lockRoom(tx, roomId);
  const canceled = await tx
    .update(roomBookings)
    .set({ canceledAt: new Date(), canceledBy: actorId })
    .where(and(inArray(roomBookings.groupId, groupIds), isNull(roomBookings.canceledAt)))
    .returning({ groupId: roomBookings.groupId });
  return new Set(canceled.map((row) => row.groupId)).size;
}

/** The caller's active booking groups from `fromDate` on, by date then first period. */
export async function listMyBookings(user: SchoolUser, fromDate: string): Promise<MyBooking[]> {
  const rows = await withSchool(user.schoolId, (tx) =>
    tx
      .select({
        groupId: roomBookings.groupId,
        seriesId: roomBookings.seriesId,
        roomId: roomBookings.roomId,
        roomName: rooms.name,
        date: roomBookings.date,
        period: roomBookings.period,
        note: roomBookings.note,
      })
      .from(roomBookings)
      .innerJoin(rooms, eq(rooms.id, roomBookings.roomId))
      .where(
        and(eq(roomBookings.staffUserId, user.id), gte(roomBookings.date, fromDate), isNull(roomBookings.canceledAt)),
      )
      .orderBy(asc(roomBookings.date), asc(roomBookings.period)),
  );
  const groups = new Map<string, MyBooking>();
  for (const { period, ...row } of rows) {
    const group = groups.get(row.groupId);
    if (group) group.periods.push(period);
    else groups.set(row.groupId, { ...row, periods: [period] });
  }
  return [...groups.values()];
}
