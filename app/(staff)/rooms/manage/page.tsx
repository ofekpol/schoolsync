import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getStaffUser } from "@/lib/auth/session";
import { requireService } from "@/lib/auth/service-guard";
import { isDemoUser } from "@/lib/auth/demo-guard";
import { listStaffUsers } from "@/lib/db/staff";
import { hasPermission } from "@/lib/permissions";
import { listArchivedRooms, listRooms } from "@/lib/rooms/rooms";
import { getWeek } from "@/lib/rooms/week";
import { DEFAULT_WEEK } from "@/lib/rooms/week-schema";
import { StaffTabs, type StaffTab } from "@/components/admin/StaffTabs";
import { RoomsList } from "@/components/rooms/RoomsList";
import { WeekEditor } from "@/components/rooms/WeekEditor";
import { WeeklySlotsGrid } from "@/components/rooms/WeeklySlotsGrid";

/**
 * Rooms set-up for `rooms.manage`, one tab each: fixed weekly use, the rooms, the school's hours.
 * While something is missing the page opens on it: hours first, then rooms.
 */
export default async function RoomsManagePage({ searchParams }: { searchParams: Promise<{ tab?: string; room?: string; cell?: string }> }) {
  const user = await getStaffUser();
  if (!user) redirect("/");
  if (!user.schoolId) redirect("/auth/pending");
  await requireService(user, "rooms");
  if (!(await hasPermission(user, "rooms.manage"))) notFound();

  const [week, rooms, archivedRooms, staff, t, { tab, room, cell }] = await Promise.all([
    getWeek(user.schoolId),
    listRooms(user.schoolId),
    listArchivedRooms(user.schoolId),
    listStaffUsers(user.schoolId),
    getTranslations("rooms"),
    searchParams,
  ]);
  const staffOptions = staff
    .filter((member) => member.status === "active")
    .map((member) => ({ id: member.id, name: member.fullName, email: member.email }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  // `?tab=slots&room=…&cell=<day>-<period>` opens that cell.
  const [, day, period] = /^([0-6])-(\d{1,2})$/.exec(cell ?? "") ?? [];
  const linkedCell = day && rooms.some((r) => r.id === room) && week?.days.some((d) => d.day === Number(day) && d.periods.length >= Number(period))
    ? { roomId: room!, day: Number(day), period: Number(period) }
    : undefined;

  const card = "sg-card rounded-2xl p-4 md:p-6";
  const tabs: StaffTab[] = [
    {
      id: "slots",
      label: t("manage.slotsTitle"),
      panel: <div className={card}><WeeklySlotsGrid week={week} rooms={rooms} staff={staffOptions} initial={linkedCell} /></div>,
    },
    {
      id: "rooms",
      label: t("manage.roomsTitle"),
      panel: <div className={`${card} mx-auto max-w-2xl`}><RoomsList rooms={rooms} archived={archivedRooms} /></div>,
    },
    {
      id: "hours",
      label: t("manage.hoursTab"),
      panel: <div className={`${card} mx-auto max-w-2xl`}><WeekEditor initial={week ?? DEFAULT_WEEK} isNew={!week} /></div>,
    },
  ];
  const missing = !week ? "hours" : rooms.length === 0 ? "rooms" : undefined;

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 pb-12 pt-6 md:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("manage.title")}</h1>
        <Link href="/rooms" className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:bg-neutral-50 active:scale-[0.98]">
          <ChevronRight aria-hidden="true" className="size-4 ltr:rotate-180" />
          {t("backToRooms")}
        </Link>
      </header>
      {isDemoUser(user) && (
        <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">{t("errors.demo_disabled")}</p>
      )}
      <StaffTabs tabs={tabs} initialTab={tab ?? missing} label={t("manage.tabsLabel")} />
    </main>
  );
}
