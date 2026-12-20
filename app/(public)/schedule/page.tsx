import { PublicSchoolPage } from "@/components/public/PublicSchoolPage";

/** PRD §11 — public freshness ≤ 5 s after publish, same as the full public viewer. */
export const revalidate = 5;

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** `?school=` must be the school's secret link token; a slug or nothing → "link required". */
export default async function ReadOnlySchedulePage({ searchParams }: PageProps) {
  const sp = await searchParams;
  return <PublicSchoolPage accessToken={sp.school} searchParams={sp} missing="linkRequired" />;
}
