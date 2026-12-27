"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { filterDay, type DayView } from "@/lib/rooms/day";
import { currentPeriod } from "@/lib/rooms/spans";
import { firstOpenSchoolDate } from "@/lib/rooms/week-schema";
import { formatCalendarDate, jerusalemTimeString } from "@/lib/datetime";
import { BookingNotice, type BookingOutcome } from "../BookingNotice";
import { MyBookings } from "../MyBookings";
import { BoardFilters } from "./BoardFilters";
import { BookingSheet } from "./BookingSheet";
import { DayGrid, DayStrips } from "./DayGrid";
import { DayPicker, adjacentSchoolDays } from "./DayPicker";
import { DayNotice, Legend } from "./DayNotice";
import { NO_FILTER, type RoomsFilters } from "./rooms-query";
import type { BoardContext, MyBooking, SheetTarget } from "./types";
import { useMyBookings } from "./use-my-bookings";
import { useRoomDays } from "./use-room-days";
import { useRoomsFilters } from "./use-rooms-filters";

interface Props {
  ctx: BoardContext;
  /** The unfiltered day for `initialFilters.date`, rendered on the server. */
  initialDay: DayView;
  initialFilters: RoomsFilters;
  initialBookings: MyBooking[];
  /** Open on this room's panel (`/rooms?date=…&room=…`). */
  initialSheet?: SheetTarget;
}

/** The school's wall-clock "HH:MM", ticking each minute, starting from the server's value. */
function useNowTime(initial: string): string {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    const tick = () => setNow(jerusalemTimeString(new Date()));
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * The rooms day board. One day's rooms load once; date moves fetch (and prefetch the days around);
 * filters only narrow what is already here. Booking happens in a panel over the board.
 */
export function RoomsBoard({ ctx, initialDay, initialFilters, initialBookings, initialSheet }: Props) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const { filters, update } = useRoomsFilters(initialFilters, ctx.defaultDate);
  const days = useRoomDays(initialDay, filters.date);
  const mine = useMyBookings(initialBookings);
  const refreshMine = mine.refresh;
  const [sheet, setSheet] = useState<SheetTarget | null>(initialSheet ?? null);
  const [notice, setNotice] = useState<BookingOutcome | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Only a panel closed by a booking hands focus to the notice.
  const justBooked = useRef(false);
  const nowTime = useNowTime(ctx.nowTime);
  const { prefetch, reload, forget } = days;

  const shown = useMemo(
    () => filterDay(days.day, { periods: filters.periods, freeOnly: filters.view === "free", mine: filters.view === "mine", q: filters.q }),
    [days.day, filters.periods, filters.view, filters.q],
  );
  const nowPeriod = days.day.date === ctx.today ? currentPeriod(days.day.periods, nowTime) : null;

  useEffect(() => {
    if (!days.loading) prefetch(adjacentSchoolDays(filters.date, ctx.week));
  }, [days.loading, filters.date, ctx.week, prefetch]);

  // A link that opened a room's panel must not open it again on reload: rewrite the address without it.
  const fromLink = initialSheet !== undefined;
  useEffect(() => {
    if (fromLink) update({});
  }, [fromLink, update]);

  const goTo = useCallback((date: string) => update({ date }), [update]);
  const openSheet = useCallback((target: SheetTarget) => {
    justBooked.current = false;
    // Skipped dates of a weekly repeat stay until dismissed; a plain confirmation has done its job.
    setNotice((current) => (current?.series?.skipped.length ? current : null));
    setSheet(target);
  }, []);
  const open = useCallback(
    (roomId: string, period?: number) => openSheet({ roomId, date: filters.date, period }),
    [openSheet, filters.date],
  );
  const openTarget = useRef(sheet);
  openTarget.current = sheet;
  const booked = (outcome: BookingOutcome, from: SheetTarget | null) => {
    setNotice(outcome);
    // The panel may have been closed, and another opened, while the request was on its way.
    if (openTarget.current !== from) return;
    justBooked.current = true;
    setSheet(null);
  };
  const changed = useCallback(async () => {
    await Promise.all([reload(), mine.refresh()]);
  }, [reload, mine]);
  const bookingsCanceled = useCallback(async (dates: string[]) => {
    // The shown day refreshes now; other cached days are fetched again when opened.
    forget(dates.filter((d) => d !== filters.date));
    await Promise.all([dates.includes(filters.date) ? reload() : null, refreshMine()]);
  }, [forget, reload, refreshMine, filters.date]);
  const openBooking = (b: MyBooking) => {
    goTo(b.date);
    openSheet({ roomId: b.roomId, date: b.date });
  };

  const isToday = filters.date === ctx.today;
  // Looking at today after its last period: offer the next school day.
  const nextSchoolDay = isToday && ctx.week ? firstOpenSchoolDate(ctx.week, ctx.today, nowTime) : null;
  const dayOver = nextSchoolDay !== null && nextSchoolDay !== ctx.today;
  const nextDay = adjacentSchoolDays(filters.date, ctx.week).find((d) => d > filters.date && (!ctx.yearEnd || d <= ctx.yearEnd));
  const yearEnded = ctx.yearEnd && filters.date > ctx.yearEnd ? ctx.yearEnd : null;
  /** For buttons that disappear once pressed: the day's heading takes the focus. */
  const andFocusDay = (act: () => void) => () => {
    act();
    headingRef.current?.focus();
  };
  const filtered = filters.view !== "all" || filters.q !== "";

  return (
    <>
      <div className="sg-card space-y-3 rounded-2xl p-3 md:p-4">
        <DayPicker date={filters.date} today={ctx.today} week={ctx.week} yearEnd={ctx.yearEnd} onChange={goTo} />
        <div className="border-t border-neutral-200 pt-3">
          <BoardFilters filters={filters} today={ctx.today} yearEnd={ctx.yearEnd} periods={days.day.periods} onChange={update} />
        </div>
      </div>

      <section aria-labelledby="rooms-day-heading" aria-busy={days.loading} className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <h2 ref={headingRef} tabIndex={-1} id="rooms-day-heading" className="outline-none flex items-baseline gap-2 text-xl font-bold text-neutral-900">
            {formatCalendarDate(filters.date, locale, filters.date.slice(0, 4) !== ctx.today.slice(0, 4))}
            {isToday && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-800">{t("today")}</span>}
          </h2>
          <Legend />
        </div>
        {notice && <BookingNotice ref={noticeRef} outcome={notice} onDismiss={() => setNotice(null)} />}
        {dayOver && (
          <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-900">
            {t("board.dayOver")}
            <button type="button" onClick={andFocusDay(() => goTo(nextSchoolDay))} className="font-semibold underline underline-offset-2">
              {t("board.goNextDay")}
            </button>
          </p>
        )}
        <div className="relative">
          {days.loading && !days.failed && (
            <div role="status" className="absolute inset-x-0 -top-1.5 z-20 h-0.5 overflow-hidden rounded-full bg-blue-100">
              <span className="sr-only">{t("loading")}</span>
              <span className="block h-full w-1/3 animate-[sg-route-progress_1s_ease-in-out_infinite] bg-blue-600 motion-reduce:animate-none" />
            </div>
          )}
          <div className={days.loading ? "opacity-60 transition-opacity duration-150" : "transition-opacity duration-150"}>
            <DayNotice weekSet={ctx.week !== null} day={shown} canManage={ctx.canManage} filtered={filtered}
              failed={days.failed} onRetry={andFocusDay(() => void reload())} yearEnded={yearEnded}
              onNextDay={nextDay ? andFocusDay(() => goTo(nextDay)) : null} onToday={andFocusDay(() => goTo(ctx.today))}
              onClearFilters={andFocusDay(() => update(NO_FILTER))}>
              <DayGrid day={shown} nowPeriod={nowPeriod} onOpen={open} />
              <DayStrips day={shown} nowPeriod={nowPeriod} onOpen={open} />
            </DayNotice>
          </div>
        </div>
      </section>

      <section aria-labelledby="my-bookings-heading" className="space-y-3">
        <h2 id="my-bookings-heading" className="text-lg font-bold text-neutral-900">{t("myBookings")}</h2>
        <MyBookings bookings={mine.bookings} week={ctx.week} onOpen={openBooking}
          onChanged={bookingsCanceled} />
      </section>

      <BookingSheet target={sheet} day={sheet?.date === days.day.date ? days.day : null} canManage={ctx.canManage}
        readOnly={ctx.readOnly} yearEnd={ctx.yearEnd} today={ctx.today} onClose={() => setSheet(null)} onChanged={changed}
        onBooked={(outcome) => booked(outcome, sheet)} returnFocus={() => (justBooked.current ? noticeRef.current : null)} />
    </>
  );
}
