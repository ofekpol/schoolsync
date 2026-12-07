import type { Route } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getStaffUser } from "@/lib/auth/session";
import { requireService } from "@/lib/auth/service-guard";
import { isDemoUser } from "@/lib/auth/demo-guard";
import { formatCalendarDate, jerusalemDateString } from "@/lib/datetime";
import { hasPermission } from "@/lib/permissions";
import { getDay } from "@/lib/rooms/occupancy";
import { getActiveYearEnd } from "@/lib/db/schools";
import { DateSchema, PeriodSchema, RoomIdSchema } from "@/lib/validations/rooms";
import { RoomDayBooking } from "@/components/rooms/RoomDayBooking";
import { AutoSubmitForm } from "@/components/rooms/AutoSubmitForm";
import { DayNav } from "@/components/rooms/DayNav";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string; period?: string }>;
}

/** One room's day: book free periods in a row, cancel your own (managers: anyone's). */
export default async function RoomDayPage({ params, searchParams }: PageProps) {
  const user = await getStaffUser();
  if (!user) redirect("/");
  if (!user.schoolId) redirect("/auth/pending");
  await requireService(user, "rooms");
  if (!(await hasPermission(user, "rooms.book"))) notFound();

  const id = RoomIdSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const search = await searchParams;
  const today = jerusalemDateString(new Date());
  const date = DateSchema.safeParse(search.date).data ?? today;
  const period = PeriodSchema.safeParse(Number(search.period)).data;

  const [day, canManage, t, locale, yearEnd] = await Promise.all([
    getDay(user.schoolId, date, {}, user.id),
    hasPermission(user, "rooms.manage"),
    getTranslations("rooms"),
    getLocale(),
    getActiveYearEnd(user.schoolId),
  ]);
  const room = day.rooms.find((r) => r.id === id.data);
  if (!room) notFound();

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 pb-12 pt-6">
      <Link href={`/rooms?date=${date}` as Route} className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50 active:scale-[0.98]">
        <ChevronRight aria-hidden="true" className="size-4 ltr:rotate-180" />
        {t("backToRooms")}
      </Link>
      <header>
        <h1 className="text-2xl font-bold">{room.name}</h1>
        <p className="text-neutral-600">{formatCalendarDate(date, locale)}</p>
      </header>
      <AutoSubmitForm action={`/rooms/${room.id}`} className="sg-card rounded-xl p-3">
        <DayNav date={date} hrefFor={(d) => `/rooms/${room.id}?date=${d}` as Route} />
      </AutoSubmitForm>
      {day.periods.length === 0 ? (
        <p className="sg-card rounded-xl p-4 text-sm text-neutral-600">{t("noSchoolDay")}</p>
      ) : (
        <RoomDayBooking
          key={`${room.id}-${date}`}
          roomId={room.id}
          roomName={room.name}
          date={date}
          dateLabel={formatCalendarDate(date, locale)}
          periods={day.periods}
          cells={room.cells}
          initialPeriod={period}
          canManage={canManage}
          readOnly={isDemoUser(user)}
          maxRepeatUntil={yearEnd}
        />
      )}
    </main>
  );
}
