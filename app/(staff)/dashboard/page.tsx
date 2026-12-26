import Link from "next/link";
import { Bot, ChevronDown, ListChecks } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getStaffUser } from "@/lib/auth/session";
import { isDemoUser } from "@/lib/auth/demo-guard";
import { requireService } from "@/lib/auth/service-guard";
import {
  getEditorAllowedGrades,
  getEditorDashboardEvents,
  listEventTypes,
} from "@/lib/events/queries";
import { getSchoolById } from "@/lib/db/schools";
import { getAgendaForSchool } from "@/lib/views/agenda";
import { buildWeeklyModel, parseWeekParam } from "@/lib/views/gantt-weekly";
import { buildCalendarRangeFromEvents } from "@/lib/views/date-range";
import { getDashboardGradeSelection, visibleWeeklyGrades } from "@/lib/dashboard/grade-filter";
import { getGradeColors } from "@/lib/db/grade-colors";
import { DashboardCalendar } from "@/components/dashboard/DashboardCalendar";
import { TOOLBAR_BUTTON_CLASS } from "@/components/dashboard/toolbar-styles";
import { CalendarImportButton } from "@/components/admin/CalendarImportButton";
import { importTemplateCsv } from "@/lib/import/calendar-import";
import { SmartAdderButton } from "@/components/ai/SmartAdderButton";
import { isAiEnabled } from "@/lib/ai/model";
import { SCHOOL_GRADES } from "@/lib/grades";
import { seriesCreatedBy } from "@/lib/events/series";

const ALL_GRADES: number[] = [...SCHOOL_GRADES];

interface PageProps {
  searchParams: Promise<{
    view?: string;
    week?: string;
    month?: string;
    grades?: string | string[];
    event?: string;
  }>;
}

/**
 * Staff/admin dashboard — school-wide weekly/monthly calendar.
 * Clicking a day opens the quick event popup with that date selected.
 * Personal drafts live under a collapsible "My drafts" section.
 */
export default async function DashboardPage({ searchParams }: PageProps) {
  const user = await getStaffUser();
  if (!user) redirect("/");
  if (!user.schoolId) redirect("/auth/pending");
  await requireService(user, "gantt");

  const sp = await searchParams;
  const view =
    sp.view === "weekly" || (sp.view !== "monthly" && sp.week !== undefined) ? "weekly" : "monthly";

  const [school, myEvents, eventTypeList, allowedGrades, gradeColors, mySeries] = await Promise.all([
    getSchoolById(user.schoolId),
    getEditorDashboardEvents(user.schoolId, user.id),
    listEventTypes(user.schoolId),
    user.role === "editor"
      ? getEditorAllowedGrades(user.schoolId, user.id)
      : Promise.resolve(ALL_GRADES),
    getGradeColors(user.schoolId),
    seriesCreatedBy(user.schoolId, user.id),
  ]);
  const gradeSelection = getDashboardGradeSelection(allowedGrades, sp.grades);
  const agendaItems = await getAgendaForSchool(user.schoolId, {
    grades: gradeSelection.dataGrades,
    dismissedByStaffId: user.id,
  });

  const t = await getTranslations("dashboard");
  const tc = await getTranslations("common");
  const tAgents = await getTranslations("agents");

  const draftCount = myEvents.filter((event) => event.status === "draft").length;
  const editableEventIds = new Set(myEvents.map((event) => event.id));
  const serializedEvents = agendaItems.map((e) => ({
    id: e.id,
    title: e.title,
    startAt: e.startAt.toISOString(),
    endAt: e.endAt.toISOString(),
    allDay: e.allDay,
    description: e.description,
    location: e.location,
    eventTypeId: e.eventTypeId ?? "",
    eventTypeKey: e.eventTypeKey,
    eventTypeLabelHe: e.eventTypeLabelHe,
    eventTypeColor: e.eventTypeColor,
    eventTypeGlyph: e.eventTypeGlyph,
    grades: e.grades,
    seriesId: e.seriesId ?? null,
    status: e.status ?? "approved",
    isCanceled: e.isCanceled === true,
    isUpdated: e.isUpdated === true,
    canEdit: e.isCanceled !== true && (user.role === "admin" || editableEventIds.has(e.id)),
    canEditSeries: e.seriesId != null && (user.role === "admin" || mySeries.has(e.seriesId)),
  }));

  const weeklyModel = buildWeeklyModel(
    parseWeekParam(sp.week),
    agendaItems,
    visibleWeeklyGrades(allowedGrades, gradeSelection.selectedGrades),
    new Date(),
  );

  const calendarRange = buildCalendarRangeFromEvents(agendaItems);

  return (
    <main className="pb-12">
      {school && (
        <DashboardCalendar
          title={t("title")}
          view={view}
          weeklyModel={weeklyModel}
          events={serializedEvents}
          calendarRange={calendarRange}
          schoolName={school.name}
          eventTypes={eventTypeList}
          allowedGrades={allowedGrades}
          selectedGrades={gradeSelection.selectedGrades}
          gradeColors={gradeColors}
          canCreateEvents={user.role !== "viewer"}
          initialEventId={typeof sp.event === "string" ? sp.event : undefined}
          createActions={
            isAiEnabled() && !isDemoUser(user) ? (
              <SmartAdderButton eventTypes={eventTypeList} allowedGrades={allowedGrades} />
            ) : undefined
          }
          exportActions={
            <>
              {user.role !== "viewer" && draftCount > 0 && (
                <Link href="/events/drafts" className={TOOLBAR_BUTTON_CLASS}>
                  <ListChecks className="size-4 text-[var(--sg-studio-blue)]" aria-hidden="true" />
                  {t("reviewDrafts")}
                  <span className="rounded-full bg-[var(--sg-studio-blue-soft)] px-2 text-xs font-semibold text-[var(--sg-accent-ink)] tabular-nums">
                    {draftCount}
                  </span>
                </Link>
              )}
              {user.role === "admin" && (
                <CalendarImportButton
                  template={importTemplateCsv()}
                  typeLabels={Object.fromEntries(eventTypeList.map((type) => [type.id, type.labelHe]))}
                  buttonClassName={TOOLBAR_BUTTON_CLASS}
                />
              )}
              {user.role !== "viewer" && !isDemoUser(user) && !user.isPlatformSupport && (
                <Link href="/profile/agents" className={TOOLBAR_BUTTON_CLASS}>
                  <Bot className="size-4" aria-hidden="true" />
                  {tAgents("title")}
                </Link>
              )}
            </>
          }
        />
      )}

      <section className="mt-8 px-6">
        <details className="group sg-card rounded-2xl">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-5 py-4 text-base font-semibold text-[var(--sg-ink)] [&::-webkit-details-marker]:hidden">
            <ChevronDown
              className="size-4 text-[var(--sg-ink-soft)] transition-transform duration-200 group-open:rotate-180"
              aria-hidden="true"
            />
            {t("myDrafts")}
            <span className="rounded-full bg-[var(--sg-studio-blue-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--sg-accent-ink)] tabular-nums">
              {myEvents.length}
            </span>
          </summary>
          {myEvents.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-[var(--sg-ink-mute)]">{t("empty")}</p>
          ) : (
            <ul className="divide-y divide-black/[0.06] border-t border-black/[0.06] px-2 pb-2">
              {myEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex items-center justify-between gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-[var(--sg-surface-2)]"
                >
                  <div>
                    <p className="font-medium text-[var(--sg-ink)]">{event.title || tc("unnamed")}</p>
                    <p className="text-sm text-[var(--sg-ink-mute)] tabular-nums">
                      {event.startAt
                        ? new Intl.DateTimeFormat("he-IL", {
                            timeZone: "Asia/Jerusalem",
                          }).format(new Date(event.startAt))
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge
                      status={event.status}
                      label={t(`status.${event.status}` as `status.${typeof event.status}`)}
                    />
                    {(event.status === "draft" || event.status === "approved") && (
                      <Link
                        href={`/events/new?resumeId=${event.id}`}
                        className="text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
                      >
                        {event.status === "draft" ? t("resume") : t("edit")}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>
    </main>
  );
}

function StatusBadge({ status, label }: { status: string; label: string }) {
  const styles: Record<string, string> = {
    draft: "bg-neutral-100 text-neutral-700",
    approved: "bg-green-100 text-green-800",
    canceled: "bg-red-100 text-red-800",
  };
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? "bg-neutral-100 text-neutral-700"}`}
    >
      {label}
    </span>
  );
}
