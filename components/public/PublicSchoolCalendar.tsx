"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AppHeader } from "@/components/AppHeader";
import { DashboardCalendar } from "@/components/dashboard/DashboardCalendar";
import { buildWeeklyModel } from "@/lib/views/gantt-weekly";
import type { PublicViewerEvent } from "@/lib/views/public-viewer";
import type { PublicViewerYear } from "@/lib/views/public-viewer-data";
import { usePublicViewerEvents } from "@/lib/views/use-public-viewer-events";
import type { GradeColorMap } from "@/lib/grade-colors";
import { SCHOOL_GRADES } from "@/lib/grades";

const ALL_GRADES: number[] = [...SCHOOL_GRADES];

export interface PublicSchoolCalendarProps {
  accessToken: string;
  schoolName: string;
  view: "weekly" | "monthly";
  /** Sunday (UTC midnight, ISO) of the week the weekly view opens on. */
  weekStartIso: string;
  selectedGrades: number[];
  year: PublicViewerYear;
  gradeColors: GradeColorMap;
  initialEvents: PublicViewerEvent[];
  initialEventsSignature: string;
}

/** The staff calendar, read-only, for guests on a school link. Polls so it stays ≤ 5 s fresh. */
export function PublicSchoolCalendar({
  accessToken,
  schoolName,
  view,
  weekStartIso,
  selectedGrades,
  year,
  gradeColors,
  initialEvents,
  initialEventsSignature,
}: PublicSchoolCalendarProps) {
  const t = useTranslations("dashboard");
  const ts = useTranslations("schedule");
  const polled = usePublicViewerEvents({ accessToken, initialEvents, initialEventsSignature });
  const events = useMemo(
    () =>
      polled.map((event) => ({
        ...event,
        seriesId: event.seriesId ?? null,
        status: event.status ?? ("approved" as const),
        isCanceled: event.isCanceled === true,
        isUpdated: event.isUpdated === true,
        canEdit: false,
      })),
    [polled],
  );
  // DashboardCalendar rebuilds the model from events; only weekStart matters here.
  const weeklyModel = useMemo(
    () => buildWeeklyModel(new Date(weekStartIso), [], ALL_GRADES, new Date()),
    [weekStartIso],
  );

  return (
    <>
      <AppHeader title={schoolName} rightSlot={<LoginLink label={ts("login")} />} />
      <main className="min-h-screen bg-[var(--sg-page)] pb-12">
        <div className="px-6 pt-6">
          <h2 className="text-2xl font-bold">{t("title")}</h2>
        </div>
        <DashboardCalendar
          view={view}
          weeklyModel={weeklyModel}
          events={events}
          calendarRange={year}
          schoolName={schoolName}
          eventTypes={[]}
          allowedGrades={ALL_GRADES}
          selectedGrades={selectedGrades}
          gradeColors={gradeColors}
          canCreateEvents={false}
          canDismiss={false}
        />
      </main>
    </>
  );
}

function LoginLink({ label }: { label: string }) {
  return (
    <Link
      href="/auth/login"
      // Opening the login page ends a demo session (middleware.ts); a prefetch must not.
      prefetch={false}
      className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
    >
      {label}
    </Link>
  );
}
