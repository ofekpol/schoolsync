import { notFound } from "next/navigation";
import { PublicSchoolCalendar } from "@/components/public/PublicSchoolCalendar";
import { SchoolLinkRequired } from "@/components/public/SchoolLinkRequired";
import { getDashboardGradeSelection } from "@/lib/dashboard/grade-filter";
import { SCHOOL_GRADES } from "@/lib/grades";
import { parseWeekParam } from "@/lib/views/gantt-weekly";
import { loadPublicViewerData } from "@/lib/views/public-viewer-data";

type Search = Record<string, string | string[] | undefined>;

interface Props {
  accessToken: unknown;
  searchParams: Search;
  /** Old /calendar and /agenda links open on a fixed view; otherwise `?view=` / `?week=` decide. */
  forcedView?: "weekly" | "monthly";
  /** /schedule shows a "link required" screen instead of a 404. */
  missing?: "notFound" | "linkRequired";
}

/** Every guest surface (`/<token>`, its old sub-routes, `/schedule`) renders the same read-only calendar. */
export async function PublicSchoolPage({ accessToken, searchParams: sp, forcedView, missing = "notFound" }: Props) {
  const data = await loadPublicViewerData(accessToken);
  if (!data) {
    if (missing === "linkRequired") return <SchoolLinkRequired />;
    notFound();
  }
  const week = typeof sp.week === "string" ? sp.week : undefined;
  const view = forcedView ?? (sp.view === "weekly" || (sp.view !== "monthly" && week) ? "weekly" : "monthly");

  return (
    <PublicSchoolCalendar
      accessToken={data.school.accessToken}
      schoolName={data.school.name}
      view={view}
      weekStartIso={parseWeekParam(week).toISOString()}
      selectedGrades={getDashboardGradeSelection([...SCHOOL_GRADES], sp.grades).selectedGrades}
      year={data.year}
      gradeColors={data.gradeColors}
      initialEvents={data.events}
      initialEventsSignature={data.eventSignature}
    />
  );
}
