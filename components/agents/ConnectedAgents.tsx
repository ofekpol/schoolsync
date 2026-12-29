"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { OAuthGrant } from "@supabase/supabase-js";
import { formatShortCalendarDate, jerusalemDateString, jerusalemTimeString } from "@/lib/datetime";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** An agent registers anew each time it connects, so one agent can hold several grants. The newest stands for it. */
function newestPerAgent(grants: OAuthGrant[]): OAuthGrant[] {
  return [...grants]
    .sort((a, b) => Date.parse(b.granted_at) - Date.parse(a.granted_at))
    .filter((grant, index, all) => all.findIndex((other) => other.client.name === grant.client.name) === index);
}

/** The AI agents connected to the signed-in account, each with a disconnect button. */
export function ConnectedAgents() {
  const t = useTranslations("agents");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null);
  const [error, setError] = useState<"errorList" | "errorDisconnect" | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const latestLoad = useRef(0);

  useEffect(() => {
    function load() {
      const id = ++latestLoad.current;
      createSupabaseBrowserClient()
        .auth.oauth.listGrants()
        .catch(() => ({ data: null }))
        .then(({ data }) => {
          if (id !== latestLoad.current) return;
          if (data) setGrants(data);
          setError(data ? null : "errorList");
        });
    }
    // Approving an agent happens in another tab, so the list is read again on return.
    function onVisible() {
      if (document.visibilityState === "visible") load();
    }
    load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  async function disconnect(name: string) {
    setBusyName(name);
    setError(null);
    const { oauth } = createSupabaseBrowserClient().auth;
    const ids = (grants ?? []).filter(({ client }) => client.name === name).map(({ client }) => client.id);
    const results = await Promise.all(ids.map((clientId) =>
      oauth.revokeGrant({ clientId }).catch((reason: unknown) => ({ error: reason }))));
    const closed = ids.filter((_, index) => !results[index].error);
    setBusyName(null);
    if (closed.length < ids.length) setError("errorDisconnect");
    latestLoad.current++; // A refresh still on its way would bring the agent back.
    setGrants((list) => list?.filter(({ client }) => !closed.includes(client.id)) ?? null);
  }

  return (
    <>
      {error && <p role="alert" className="px-5 py-4 text-sm text-rose-700">{t(error)}</p>}
      {!grants && !error && <p role="status" className="px-5 py-4 text-sm text-[var(--sg-ink-mute)]">{tc("loading")}</p>}
      {grants?.length === 0 && <p className="px-5 py-4 text-sm text-[var(--sg-ink-mute)]">{t("none")}</p>}
      {grants && grants.length > 0 && (
        <ul className="divide-y divide-[var(--sg-hairline-2)]">
          {newestPerAgent(grants).map(({ client, granted_at }) => (
            <li key={client.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="font-semibold break-words">{client.name}</p>
                <p className="text-sm text-[var(--sg-ink-mute)]">
                  {t("connectedOn", {
                    date: formatShortCalendarDate(jerusalemDateString(new Date(granted_at)), locale, false),
                    time: jerusalemTimeString(new Date(granted_at)),
                  })}
                </p>
              </div>
              <button type="button" disabled={busyName !== null} onClick={() => void disconnect(client.name)}
                aria-label={t("disconnectNamed", { name: client.name })}
                className="min-h-11 shrink-0 rounded-full border border-[var(--sg-hairline)] px-4 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60">
                {t("disconnect")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
