import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConnectAgent } from "@/components/agents/ConnectAgent";
import { ConnectedAgents } from "@/components/agents/ConnectedAgents";
import { StaffShell } from "@/components/staff/StaffShell";
import { signedOutPath } from "@/lib/auth/demo-guard";
import { getStaffUser } from "@/lib/auth/session";
import { toAgentUser } from "@/lib/mcp/auth";
import { MCP_PATH } from "@/lib/mcp/origin";

/** Where a teacher finds the address for their AI agent and disconnects agents. */
export default async function AgentsPage() {
  const user = await getStaffUser();
  if (!user) redirect(await signedOutPath());
  if (!(await toAgentUser(user))) redirect("/dashboard");
  const t = await getTranslations("agents");
  const requestHeaders = await headers();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? `${requestHeaders.get("x-forwarded-proto") ?? "https"}://${requestHeaders.get("host")}`;

  return (
    <StaffShell user={user} withChat={false}>
      <main className="mx-auto w-full max-w-3xl px-4 pt-8 pb-16 sm:pt-12">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <div className="sg-card mt-6 rounded-2xl">
          <ConnectAgent url={`${origin.replace(/\/$/, "")}${MCP_PATH}`} />
        </div>
        <h2 className="mt-10 text-xl font-semibold">{t("connected")}</h2>
        <div className="sg-card mt-4 rounded-2xl">
          <ConnectedAgents />
        </div>
      </main>
    </StaffShell>
  );
}
