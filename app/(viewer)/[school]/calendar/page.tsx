import { PublicSchoolPage } from "@/components/public/PublicSchoolPage";

/** PRD §11 — public freshness ≤ 5 s after publish. */
export const revalidate = 5;

interface PageProps {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CalendarPage({ params, searchParams }: PageProps) {
  const [{ school }, sp] = await Promise.all([params, searchParams]);
  return <PublicSchoolPage accessToken={school} searchParams={sp} forcedView="monthly" />;
}
