import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { withSchool } from "@/lib/db/client";
import { getActiveAcademicYearId } from "@/lib/db/schools";
import { academicYears } from "@/lib/db/schema";
import { roomBookingSeries, roomBookings, roomSlotReleases, roomWeeklySlots, rooms } from "@/lib/db/schema-rooms";
import { addCalendarDays, jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { expandWeekly, weekdayOf, type WeeklyRule } from "@/lib/recurrence";
import type { SchoolUser } from "./guard";
import { assertCanBook } from "./access-loss";
import { RoomsError, isUniqueViolation } from "./errors";
import { lockRoom } from "./rooms";
import { dayOfDate, periodOf, readWeek, upcomingBookings, type Tx, type Week } from "./week";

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
  /** Dates canceled on their own: an edit of the series does not book them again. */
  canceledDates: string[];
  /** The first later date booked in other periods, or with another note, than the asked one: saving from here moves it too. */
  later: { date: string; periods: number[]; note: string | null } | null;
}

/** What a cancel from one of a series' dates applies to beside that date itself. */
export type SeriesCancelScope = "following" | "series";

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
  /** Its bookings don't count: an edit replaces them. */
  ownSeriesId?: string,
): Promise<Map<string, SkipReason>> {
  const today = jerusalemDateString(now);
  const time = jerusalemTimeString(now);
  const blockedBySlot = await slotDates(tx, roomId, yearId, input.periods, dates);
  const taken = await tx
    .selectDistinct({ date: roomBookings.date })
    .from(roomBookings)
    .where(
      and(
        eq(roomBookings.roomId, roomId),
        inArray(roomBookings.date, dates),
        inArray(roomBookings.period, input.periods),
        isNull(roomBookings.canceledAt),
        ownSeriesId ? or(isNull(roomBookings.seriesId), ne(roomBookings.seriesId, ownSeriesId)) : undefined,
      ),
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

/** Older edits stamped the two sides by different clocks, milliseconds apart. */
const EDIT_WINDOW_MS = 1000;

/**
 * The series' dates that someone canceled on their own, as opposed to dates an edit replaced or a cancel
 * "from here on" cut off (those are after `until`).
 * An edit stamps the rows it replaces (canceled_at) and the ones it books instead (created_at) together,
 * so a cancel with no booking made at that moment was deliberate.
 * shortcut: a date cut by "from here on" that a later extension could not book again also counts as
 * canceled; record the reason in a column if that ever matters.
 */
async function canceledDates(tx: Tx, seriesId: string, until: string): Promise<string[]> {
  const rows = await tx
    .select({ date: roomBookings.date, createdAt: roomBookings.createdAt, canceledAt: roomBookings.canceledAt })
    .from(roomBookings)
    .where(eq(roomBookings.seriesId, seriesId));
  const isEdit = (at: Date) => rows.some((row) => Math.abs(row.createdAt.getTime() - at.getTime()) < EDIT_WINDOW_MS);
  const active = new Set(rows.filter((row) => !row.canceledAt).map((row) => row.date));
  const canceled = rows.filter(
    (row) => row.date <= until && row.canceledAt && !active.has(row.date) && !isEdit(row.canceledAt),
  );
  return [...new Set(canceled.map((row) => row.date))].sort();
}

/** Books every free date of the rule into `seriesId`, minus `except`; throws `nothing_free` when none is. */
async function bookDates(
  tx: Tx, user: SchoolUser, roomId: string, yearId: string, input: SeriesBookingInput, seriesId: string, now: Date,
  except: string[] = [],
): Promise<Omit<BookSeriesResult, "seriesId">> {
  const week = await readWeek(tx, user.schoolId, true);
  if (!week) throw new RoomsError("no_week");
  const planned = await planDates(tx, input, yearId, jerusalemDateString(now));
  const dates = planned.filter((date) => !except.includes(date));
  if (dates.length === 0) throw new RoomsError("nothing_free");
  const reasons = await classify(tx, roomId, yearId, week, input, dates, now);
  const free = dates.filter((date) => !reasons.has(date));
  if (free.length === 0) throw new RoomsError("nothing_free");
  const note = input.note?.trim() || null;
  await tx.insert(roomBookings).values(
    free.flatMap((date) => {
      const groupId = randomUUID();
      return input.periods.map((period) => ({
        schoolId: user.schoolId, roomId, groupId, date, period, staffUserId: user.id, note, seriesId, createdAt: now,
      }));
    }),
  );
  return { booked: free, skipped: [...reasons].map(([date, reason]) => ({ date, reason })) };
}

/**
 * What booking the rule would do, without booking: its dates, and why some would be skipped.
 * `seriesId` previews an edit of that series. Null when the room or the series is unknown.
 */
export function previewSeries(
  user: SchoolUser, roomId: string, input: SeriesBookingInput, canManage: boolean, seriesId?: string,
): Promise<Omit<BookSeriesResult, "seriesId"> | null> {
  const now = new Date();
  return inSchoolYear(user, async (tx, yearId) => {
    const [room] = await tx.select({ id: rooms.id }).from(rooms).where(and(eq(rooms.id, roomId), isNull(rooms.archivedAt)));
    const series = seriesId ? await ownSeries(tx, seriesId, user, canManage) : null;
    if (!room || (seriesId && !series)) return null;
    const week = await readWeek(tx, user.schoolId);
    if (!week) throw new RoomsError("no_week");
    const except = series ? await canceledDates(tx, series.id, series.until) : [];
    const dates = (await planDates(tx, input, yearId, jerusalemDateString(now))).filter((date) => !except.includes(date));
    const reasons = dates.length ? await classify(tx, roomId, yearId, week, input, dates, now, series?.id) : new Map<string, SkipReason>();
    return {
      booked: dates.filter((date) => !reasons.has(date)),
      skipped: [...reasons].map(([date, reason]) => ({ date, reason })),
    };
  });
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
    await assertCanBook(tx, user.schoolId, user.id);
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

/** Cancels the series' bookings from `from` on, keeping the ones today that already happened. */
async function cancelUpcoming(tx: Tx, seriesId: string, user: SchoolUser, from: string, now: Date) {
  return tx
    .update(roomBookings)
    .set({ canceledAt: now, canceledBy: user.id })
    .where(and(eq(roomBookings.seriesId, seriesId), gte(roomBookings.date, from), await upcomingBookings(tx, user.schoolId, now)));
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

/**
 * Cancels upcoming dates of the series a booking group belongs to (its owner, or a room manager): all of
 * them, or those from the group's date on, which leaves the earlier ones as a series ending before it.
 * False when there is no such series.
 */
export function cancelSeries(
  user: SchoolUser, groupId: string, canManage: boolean, scope: SeriesCancelScope,
): Promise<boolean> {
  return withSchool(user.schoolId, async (tx) => {
    const [row] = await tx
      .select({ seriesId: roomBookings.seriesId, roomId: roomBookings.roomId, date: roomBookings.date })
      .from(roomBookings)
      .where(eq(roomBookings.groupId, groupId))
      .limit(1);
    if (!row?.seriesId) return false;
    // An edit of the series under way holds this lock; its new dates must be seen here.
    await lockRoom(tx, row.roomId);
    const series = await ownSeries(tx, row.seriesId, user, canManage);
    if (!series) return false;
    const now = new Date();
    const today = jerusalemDateString(now);
    const from = scope === "following" && row.date > today ? row.date : today;
    await cancelUpcoming(tx, series.id, user, from, now);
    const kept = scope === "following" ? await firstActiveDate(tx, series.id, today) : null;
    await tx
      .update(roomBookingSeries)
      .set(
        kept
          ? { until: addCalendarDays(from, -1), startDate: kept < series.startDate ? kept : series.startDate }
          : { canceledAt: now },
      )
      .where(eq(roomBookingSeries.id, series.id));
    return true;
  });
}

/** The series' first still-booked date from `from` on, or null when none is left. */
async function firstActiveDate(tx: Tx, seriesId: string, from: string): Promise<string | null> {
  const [row] = await tx
    .select({ date: roomBookings.date })
    .from(roomBookings)
    .where(and(eq(roomBookings.seriesId, seriesId), gte(roomBookings.date, from), isNull(roomBookings.canceledAt)))
    .orderBy(asc(roomBookings.date))
    .limit(1);
  return row?.date ?? null;
}

/** Rebooks the series by a new rule: its upcoming bookings are canceled, then every free date booked. */
export function updateSeries(
  user: SchoolUser, seriesId: string, input: SeriesBookingInput, canManage: boolean,
): Promise<BookSeriesResult | null> {
  const now = new Date();
  return inSchoolYear(user, async (tx, yearId) => {
    const found = await ownSeries(tx, seriesId, user, canManage);
    if (!found) return null;
    await assertCanBook(tx, user.schoolId, found.staffUserId);
    if (!(await lockRoom(tx, found.roomId))) return null;
    // It may have been canceled or edited while this waited for the room.
    const series = await ownSeries(tx, seriesId, user, canManage);
    if (!series) return null;
    // Only the dates from the edited one on change; earlier ones keep the old rule.
    const today = jerusalemDateString(now);
    const canceled = await canceledDates(tx, seriesId, series.until);
    await cancelUpcoming(tx, seriesId, user, input.date > today ? input.date : today, now);
    // The bookings stay the original owner's even when a manager edits the series.
    const owner = { ...user, id: series.staffUserId };
    const result = await bookDates(tx, owner, series.roomId, yearId, input, seriesId, now, canceled);
    await tx.update(roomBookingSeries).set(ruleColumns(input)).where(eq(roomBookingSeries.id, seriesId));
    return { seriesId, ...result };
  });
}

/**
 * A live series' rule, for pre-filling the edit form. An earlier edit may have changed the periods and
 * note from a later date on, so they come from the bookings on `date`, the one being edited.
 */
export async function getSeries(user: SchoolUser, seriesId: string, date?: string): Promise<SeriesRule | null> {
  return withSchool(user.schoolId, async (tx) => {
    const [series] = await tx
      .select()
      .from(roomBookingSeries)
      .where(and(eq(roomBookingSeries.id, seriesId), isNull(roomBookingSeries.canceledAt)));
    if (!series) return null;
    const { id, roomId, startDate, days, intervalWeeks, until } = series;
    const byDate = new Map<string, { periods: number[]; note: string | null }>();
    if (date) {
      const rows = await tx
        .select({ date: roomBookings.date, period: roomBookings.period, note: roomBookings.note })
        .from(roomBookings)
        .where(and(eq(roomBookings.seriesId, id), gte(roomBookings.date, date), isNull(roomBookings.canceledAt)))
        .orderBy(asc(roomBookings.date), asc(roomBookings.period));
      for (const row of rows) {
        const seen = byDate.get(row.date);
        if (seen) seen.periods.push(row.period);
        else byDate.set(row.date, { periods: [row.period], note: row.note });
      }
    }
    const onDate = date ? byDate.get(date) : undefined;
    const { periods, note } = onDate ?? series;
    const differs = onDate && [...byDate].find(([, booked]) => booked.periods.join() !== periods.join() || (booked.note ?? "") !== (note ?? ""));
    const later = differs ? { date: differs[0], periods: differs[1].periods, note: differs[1].note } : null;
    return { id, roomId, startDate, periods, note, days, intervalWeeks, until, canceledDates: await canceledDates(tx, id, until), later };
  });
}
