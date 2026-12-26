import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Settings } from "lucide-react";
import { getStaffUser } from "@/lib/auth/session";
import { getActiveYearEnd } from "@/lib/db/schools";
import { isDemoUser } from "@/lib/auth/demo-guard";
import { requireService } from "@/lib/auth/service-guard";
import { jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { hasPermission } from "@/lib/permissions";
import { listMyBookings } from "@/lib/rooms/bookings";
import { getDay } from "@/lib/rooms/occupancy";
import { firstOpenSchoolDate } from "@/lib/rooms/week-schema";
import { getWeek } from "@/lib/rooms/week";
import { PeriodSchema } from "@/lib/validations/rooms";
import type { SchoolUser } from "@/lib/rooms/guard";
import { RoomsBoard } from "@/components/rooms/board/RoomsBoard";
import { parseRoomsQuery } from "@/components/rooms/board/rooms-query";

type Search = Record<string, string | string[] | undefined>;

const flatten = (search: Search) =>
  Object.fromEntries(Object.entries(search).map(([key, value]) => [key, Array.isArray(value) ? value.join(",") : value]));

/**
 * Every room's day. The server renders the first (unfiltered) day; after that the board works in
 * the browser: filters narrow what is loaded, other dates come from the rooms API.
 */
export default async function RoomsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await getStaffUser();
  if (!user) redirect("/");
  if (!user.schoolId) redirect("/auth/pending");
  await requireService(user, "rooms");
  if (!(await hasPermission(user, "rooms.book"))) notFound();

  const now = new Date();
  const today = jerusalemDateString(now);
  const nowTime = jerusalemTimeString(now);
  const week = await getWeek(user.schoolId);
  // After the school day is over (or on a day off), open on the next day the school meets.
  const defaultDate = week ? firstOpenSchoolDate(week, today, nowTime) : today;
  const search = flatten(await searchParams);
  const filters = parseRoomsQuery(search, defaultDate);
  const [day, bookings, canManage, t, yearEnd] = await Promise.all([
    getDay(user.schoolId, filters.date, {}, user.id),
    listMyBookings(user as SchoolUser, today),
    hasPermission(user, "rooms.manage"),
    getTranslations("rooms"),
    getActiveYearEnd(user.schoolId),
  ]);

  // `/rooms?date=…&room=…&period=…` opens that room's panel.
  const linkedRoom = day.rooms.find((room) => room.id === search.room);
  const period = PeriodSchema.safeParse(Number(search.period)).data;

  return (
    <main className="mx-auto max-w-[1400px] space-y-5 px-4 pb-16 pt-6 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-neutral-900">{t("title")}</h1>
        {canManage && (
          <Link href="/rooms/manage"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50">
            <Settings aria-hidden="true" className="size-4" />
            {t("manageLink")}
          </Link>
        )}
      </header>
      {search.room && !linkedRoom && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">{t("roomUnavailable")}</p>
      )}
      <RoomsBoard
        ctx={{ week, today, nowTime, defaultDate, canManage, readOnly: isDemoUser(user), yearEnd }}
        initialDay={day}
        initialFilters={filters}
        initialBookings={bookings}
        initialSheet={linkedRoom && { roomId: linkedRoom.id, date: filters.date, period }}
      />
    </main>
  );
}
