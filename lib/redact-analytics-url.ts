import { SchoolAccessTokenSchema } from "@/lib/validations/school";

/**
 * Secret links (`/invite/<token>`, `/<school token>`, `?school=`, `?token=`) work for anyone
 * who holds them, so they must not reach Vercel's analytics. Only `utm_*` parameters are kept.
 */
export function redactAnalyticsUrl(rawUrl: string): string {
  const { origin, pathname, searchParams } = new URL(rawUrl);
  const [, first = "", ...rest] = pathname.split("/");
  const campaign = new URLSearchParams([...searchParams].filter(([key]) => key.startsWith("utm_"))).toString();
  const query = campaign ? `?${campaign}` : "";

  if (first === "invite") return `${origin}/invite${query}`;
  if (SchoolAccessTokenSchema.safeParse(first).success) {
    return `${origin}/${["[school]", ...rest].join("/")}${query}`;
  }
  return `${origin}${pathname}${query}`;
}
