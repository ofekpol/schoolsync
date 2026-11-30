import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getStaffUser } from "@/lib/auth/session";
import { requireService } from "@/lib/auth/service-guard";
import { isDemoUser } from "@/lib/auth/demo-guard";
import { listStaffUsers } from "@/lib/db/staff";
import { hasPermission } from "@/lib/permissions";
import { listRooms } from "@/lib/rooms/rooms";
import { getWeek } from "@/lib/rooms/week";
import { DEFAULT_WEEK } from "@/lib/rooms/week-schema";
import { RoomsList } from "@/components/rooms/RoomsList";
import { WeekEditor } from "@/components/rooms/WeekEditor";
import { WeeklySlotsGrid } from "@/components/rooms/WeeklySlotsGrid";

/** Rooms set-up for `rooms.manage`: the school's period times, its rooms, and each room's fixed weekly use. */
export default async function RoomsManagePage() {
  const user = await getStaffUser();
  if (!user) redirect("/");
  if (!user.schoolId) redirect("/auth/pending");
  await requireService(user, "rooms");
  if (!(await hasPermission(user, "rooms.manage"))) notFound();

  const [week, rooms, staff, t, tDays] = await Promise.all([
    getWeek(user.schoolId),
    listRooms(user.schoolId),
    listStaffUsers(user.schoolId),
    getTranslations("rooms"),
    getTranslations("weekdays"),
  ]);
  // "א׳ 8 שיעורים (08:00–14:00)" per day, shown while the week editor is collapsed.
  const weekSummary = week?.days.map((d) =>
    t("manage.daySummary", {
      day: tDays(`short_${d.day}` as "short_0"),
      count: d.periods.length,
      times: `⁦${d.periods[0].start}–${d.periods.at(-1)!.end}⁩`,
    }),
  );
  const staffOptions = staff
    .filter((member) => member.status === "active")
    .map((member) => ({ id: member.id, name: member.fullName, email: member.email }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  const section = "sg-card space-y-3 rounded-2xl p-4";
  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 pb-12 pt-6 md:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t("manage.title")}</h1>
          <p className="mt-1 text-sm text-neutral-600">{t("manage.intro")}</p>
        </div>
        <Link href="/rooms" className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50 active:scale-[0.98]">
          <ChevronRight aria-hidden="true" className="size-4 ltr:rotate-180" />
          {t("backToRooms")}
        </Link>
      </header>
      {isDemoUser(user) && (
        <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">{t("errors.demo_disabled")}</p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <section aria-labelledby="rooms-heading" className={section}>
          <h2 id="rooms-heading" className="text-lg font-semibold">{t("manage.roomsTitle")}</h2>
          <RoomsList rooms={rooms} />
        </section>
        <details open={!week} className={`${section} group`}>
          <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
            <h2 id="week-heading" className="text-lg font-semibold">{t("manage.weekTitle")}</h2>
            <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50">
              <span className="group-open:hidden">{t("manage.editWeek")}</span>
              <span className="hidden group-open:inline">{t("manage.close")}</span>
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </span>
            {weekSummary && (
              <ul className="w-full space-y-0.5 text-sm text-neutral-700 group-open:hidden">
                {weekSummary.map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
          </summary>
          <p className="text-sm text-neutral-600">{t("manage.weekHint")}</p>
          <WeekEditor initial={week ?? DEFAULT_WEEK} />
        </details>
      </div>
      <section aria-labelledby="slots-heading" className={section}>
        <h2 id="slots-heading" className="text-lg font-semibold">{t("manage.slotsTitle")}</h2>
        <p className="max-w-prose text-sm text-neutral-600">{t("manage.slotsHint")}</p>
        <WeeklySlotsGrid week={week} rooms={rooms} staff={staffOptions} />
      </section>
    </main>
  );
}
