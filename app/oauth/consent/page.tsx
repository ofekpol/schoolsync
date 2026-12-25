import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConsentForm } from "@/components/agents/ConsentForm";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { getStaffUser } from "@/lib/auth/session";
import { toAgentUser } from "@/lib/mcp/auth";

export const metadata: Metadata = { robots: { index: false } };

/** Supabase's OAuth server sends teachers here to approve an AI agent (its "authorization path"). */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string | string[] }>;
}) {
  const { authorization_id: id } = await searchParams;
  const authorizationId = typeof id === "string" ? id : "";
  const user = await getStaffUser();
  if (!user) {
    const next = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
    redirect(`/auth/login?next=${encodeURIComponent(next)}` as Route);
  }
  const allowed = (await toAgentUser(user)) !== null;
  const t = await getTranslations("agents.consent");
  const tNav = await getTranslations("nav");

  return (
    <main className="sg-auth-page">
      <div className="sg-card w-full max-w-md rounded-2xl p-6 sm:p-8">
        {allowed ? (
          <ConsentForm authorizationId={authorizationId} />
        ) : (
          <div className="space-y-4 text-center">
            <h1 className="text-xl font-bold">{t("notAllowed")}</h1>
            <p className="text-sm text-[var(--sg-ink-mute)]">{t("notAllowedHint")}</p>
            <LogoutButton label={tNav("logout")} />
          </div>
        )}
      </div>
    </main>
  );
}
