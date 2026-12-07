import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, isNull, ne, notInArray, or } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { academicYears } from "@/lib/db/schema";
import { roomBookingSeries, roomBookings, roomSlotReleases, roomWeeklySlots } from "@/lib/db/schema-rooms";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { expandWeekly, weekdayOf, type WeeklyRule } from "@/lib/recurrence";
import type { SchoolUser } from "./guard";
import { RoomsError, isUniqueViolation } from "./errors";
import { lockRoom } from "./rooms";
import { dayOfDate, periodOf, readWeek, type Tx, type Week } from "./week";

export type SkipReason = "not_in_week" | "period_over" | "slot_taken" | "booked";

export interface SeriesBookingInput {
  date: string;
  periods: number[];
  note?: string | null;
  recurrence: WeeklyRule;
}

export interface BookSeriesResult {
  seriesId: string;
  booked: string[];
  skipped: { date: string; reason: SkipReason }[];
}

export interface SeriesRule {
  id: string;
  roomId: string;
  startDate: string;
  periods: number[];
  note: string | null;
  days: number[];
  intervalWeeks: number;
  until: string;
}

/** The series' dates, after the same range checks as a single booking. */
async function planDates(tx: Tx, input: SeriesBookingInput, yearId: string, today: string): Promise<string[]> {
  const [year] = await tx
    .select({ start: academicYears.startDate, end: academicYears.endDate })
    .from(academicYears)
    .where(eq(academicYears.id, yearId));
  if (!year) throw new RoomsError("no_active_year");
  const { date, recurrence } = input;
  if (date < today || date < year.start || recurrence.until > year.end) throw new RoomsError("out_of_range");
  if (!recurrence.days.includes(weekdayOf(date))) throw new RoomsError("start_not_in_days");
  const dates = expandWeekly(date, recurrence);
  if (dates.length === 0) throw new RoomsError("no_occurrences");
  return dates;
}

/** Dates on which a weekly slot holds one of the periods and was not released for that date. */
async function slotDates(tx: Tx, roomId: string, yearId: string, periods: number[], dates: string[]): Promise<Set<string>> {
  const slots = await tx
    .select({ id: roomWeeklySlots.id, day: roomWeeklySlots.day })
    .from(roomWeeklySlots)
    .where(and(eq(roomWeeklySlots.roomId, roomId), eq(roomWeeklySlots.academicYearId, yearId), inArray(roomWeeklySlots.period, periods)));
  if (slots.length === 0) return new Set();
  const releases = await tx
    .select({ slotId: roomSlotReleases.slotId, date: roomSlotReleases.date })
    .from(roomSlotReleases)
    .where(and(inArray(roomSlotReleases.slotId, slots.map((slot) => slot.id)), inArray(roomSlotReleases.date, dates)));
  const released = new Set(releases.map((row) => `${row.slotId}:${row.date}`));
  return new Set(
    dates.filter((date) => slots.some((slot) => slot.day === dayOfDate(date) && !released.has(`${slot.id}:${date}`))),
  );
}

/** Why each date cannot be booked; dates missing from the map are free. */
async function classify(
  tx: Tx, roomId: string, yearId: string, week: Week, input: SeriesBookingInput, dates: string[], now: Date,
): Promise<Map<string, SkipReason>> {
  const today = jerusalemDateString(now);
  const time = jerusalemTimeString(now);
  const blockedBySlot = await slotDates(tx, roomId, yearId, input.periods, dates);
  const taken = await tx
    .selectDistinct({ date: roomBookings.date })
    .from(roomBookings)
    .where(
      and(eq(roomBookings.roomId, roomId), inArray(roomBookings.date, dates), inArray(roomBookings.period, input.periods), isNull(roomBookings.canceledAt)),
    );
  const booked = new Set(taken.map((row) => row.date));
  const reasons = new Map<string, SkipReason>();
  for (const date of dates) {
    const times = input.periods.map((period) => periodOf(week, date, period));
    if (times.some((t) => !t)) reasons.set(date, "not_in_week");
    else if (date === today && times.some((t) => time >= t!.end)) reasons.set(date, "period_over");
    else if (blockedBySlot.has(date)) reasons.set(date, "slot_taken");
    else if (booked.has(date)) reasons.set(date, "booked");
  }
  return reasons;
}

/** Books every free date of the rule into `seriesId`; throws `nothing_free` when none is. */
async function bookDates(
  tx: Tx, user: SchoolUser, roomId: string, yearId: string, input: SeriesBookingInput, seriesId: string, now: Date,
): Promise<Omit<BookSeriesResult, "seriesId">> {
  const week = await readWeek(tx, user.schoolId, true);
  if (!week) throw new RoomsError("no_week");
  const dates = await planDates(tx, input, yearId, jerusalemDateString(now));
  const reasons = await classify(tx, roomId, yearId, week, input, dates, now);
  const free = dates.filter((date) => !reasons.has(date));
  if (free.length === 0) throw new RoomsError("nothing_free");
  const note = input.note?.trim() || null;
  await tx.insert(roomBookings).values(
    free.flatMap((date) => {
      const groupId = randomUUID();
      return input.periods.map((period) => ({
        schoolId: user.schoolId, roomId, groupId, date, period, staffUserId: user.id, note, seriesId,
      }));
    }),
  );
  return { booked: free, skipped: [...reasons].map(([date, reason]) => ({ date, reason })) };
}

async function inSchoolYear<T>(user: SchoolUser, fn: (tx: Tx, yearId: string) => Promise<T>): Promise<T> {
  const yearId = await getActiveAcademicYearId(user.schoolId);
  if (!yearId) throw new RoomsError("no_active_year");
  try {
    return await withSchool(user.schoolId, (tx) => fn(tx, yearId));
  } catch (e) {
    if (isUniqueViolation(e)) throw new RoomsError("slot_taken");
    throw e;
  }
}

/** Books a room on a weekly repeat: every free date, the rest reported. Null when the room is unknown. */
export function bookSeries(user: SchoolUser, roomId: string, input: SeriesBookingInput): Promise<BookSeriesResult | null> {
  const now = new Date();
  return inSchoolYear(user, async (tx, yearId) => {
    if (!(await lockRoom(tx, roomId))) return null;
    const seriesId = randomUUID();
    await tx.insert(roomBookingSeries).values({ id: seriesId, schoolId: user.schoolId, roomId, staffUserId: user.id, ...ruleColumns(input) });
    return { seriesId, ...(await bookDates(tx, user, roomId, yearId, input, seriesId, now)) };
  });
}

function ruleColumns(input: SeriesBookingInput) {
  const { days, intervalWeeks, until } = input.recurrence;
  return { days, intervalWeeks, until, startDate: input.date, periods: input.periods, note: input.note?.trim() || null };
}

const MAX_PERIOD = 12;

/** Today's periods that have already ended. */
async function overPeriodsToday(tx: Tx, schoolId: string, now: Date): Promise<number[]> {
  const week = await readWeek(tx, schoolId);
  if (!week) return [];
  const today = jerusalemDateString(now);
  const time = jerusalemTimeString(now);
  return Array.from({ length: MAX_PERIOD }, (_, i) => i + 1).filter((period) => {
    const times = periodOf(week, today, period);
    return times !== null && time >= times.end;
  });
}

/** Cancels the series' bookings from `from` on, keeping the ones today that already happened. */
async function cancelUpcoming(tx: Tx, seriesId: string, user: SchoolUser, from: string, now: Date) {
  const today = jerusalemDateString(now);
  const over = await overPeriodsToday(tx, user.schoolId, now);
  const notPast = over.length === 0 ? undefined : or(ne(roomBookings.date, today), notInArray(roomBookings.period, over));
  return tx
    .update(roomBookings)
    .set({ canceledAt: now, canceledBy: user.id })
    .where(and(eq(roomBookings.seriesId, seriesId), gte(roomBookings.date, from), isNull(roomBookings.canceledAt), notPast));
}

async function ownSeries(tx: Tx, seriesId: string, user: SchoolUser, canManage: boolean) {
  const [series] = await tx
    .select()
    .from(roomBookingSeries)
    .where(and(eq(roomBookingSeries.id, seriesId), isNull(roomBookingSeries.canceledAt)));
  if (!series) return null;
  if (!canManage && series.staffUserId !== user.id) throw new RoomsError("not_yours");
  return series;
}

/** Cancels the whole series a booking group belongs to (owner or room manager); false when there is none. */
export function cancelSeries(user: SchoolUser, groupId: string, canManage: boolean): Promise<boolean> {
  return withSchool(user.schoolId, async (tx) => {
    const [row] = await tx
      .select({ seriesId: roomBookings.seriesId })
      .from(roomBookings)
      .where(eq(roomBookings.groupId, groupId))
      .limit(1);
    const series = row?.seriesId ? await ownSeries(tx, row.seriesId, user, canManage) : null;
    if (!series) return false;
    const now = new Date();
    await cancelUpcoming(tx, series.id, user, jerusalemDateString(now), now);
    await tx.update(roomBookingSeries).set({ canceledAt: new Date() }).where(eq(roomBookingSeries.id, series.id));
    return true;
  });
}

/** Rebooks the series by a new rule: its upcoming bookings are canceled, then every free date booked. */
export function updateSeries(
  user: SchoolUser, seriesId: string, input: SeriesBookingInput, canManage: boolean,
): Promise<BookSeriesResult | null> {
  const now = new Date();
  return inSchoolYear(user, async (tx, yearId) => {
    const series = await ownSeries(tx, seriesId, user, canManage);
    if (!series || !(await lockRoom(tx, series.roomId))) return null;
    // Only the dates from the edited one on change; earlier ones keep the old rule.
    const today = jerusalemDateString(now);
    await cancelUpcoming(tx, seriesId, user, input.date > today ? input.date : today, now);
    // The bookings stay the original owner's even when a manager edits the series.
    const owner = { ...user, id: series.staffUserId };
    const result = await bookDates(tx, owner, series.roomId, yearId, input, seriesId, now);
    await tx.update(roomBookingSeries).set(ruleColumns(input)).where(eq(roomBookingSeries.id, seriesId));
    return { seriesId, ...result };
  });
}

/** A live series' rule, for pre-filling the edit form. */
export async function getSeries(user: SchoolUser, seriesId: string): Promise<SeriesRule | null> {
  const [series] = await withSchool(user.schoolId, (tx) =>
    tx
      .select()
      .from(roomBookingSeries)
      .where(and(eq(roomBookingSeries.id, seriesId), isNull(roomBookingSeries.canceledAt))),
  );
  if (!series) return null;
  const { id, roomId, startDate, periods, note, days, intervalWeeks, until } = series;
  return { id, roomId, startDate, periods, note, days, intervalWeeks, until };
}
