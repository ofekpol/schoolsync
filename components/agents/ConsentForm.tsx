"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { isWebOrAppUrl, leaveTo, redirectHost } from "./redirect-target";

type FormError = "expired" | "errorAnswer";

/** Asks the teacher whether an AI agent may prepare drafts for them, then returns to the agent. */
export function ConsentForm({ authorizationId }: { authorizationId: string }) {
  const t = useTranslations("agents.consent");
  const tc = useTranslations("common");
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);
  const [error, setError] = useState<FormError | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // State alone lets a double click through before the re-render.
  const answering = useRef(false);

  const returnTo = useCallback((url: string) => {
    if (!isWebOrAppUrl(url)) return setError("expired");
    leaveTo(url);
    setDone(true); // An app address (cursor://…) opens the app and leaves this page open.
  }, []);

  useEffect(() => {
    let current = true;
    createSupabaseBrowserClient()
      .auth.oauth.getAuthorizationDetails(authorizationId)
      .then(({ data }) => {
        if (!current) return;
        if (!data) setError("expired");
        else if ("redirect_url" in data) returnTo(data.redirect_url);
        else setDetails(data);
      })
      .catch(() => current && setError("expired"));
    return () => {
      current = false;
    };
  }, [authorizationId, returnTo]);

  async function answer(method: "approveAuthorization" | "denyAuthorization") {
    if (answering.current) return;
    answering.current = true;
    setBusy(true);
    setError(null);
    const { data } = await createSupabaseBrowserClient()
      .auth.oauth[method](authorizationId, { skipBrowserRedirect: true })
      .catch(() => ({ data: null }));
    if (data) return returnTo(data.redirect_url);
    answering.current = false;
    setBusy(false);
    setError("errorAnswer");
  }

  if (done) return <p role="status">{t("done")}</p>;
  if (!details) {
    return error ? <p role="alert">{t(error)}</p> : <p role="status">{tc("loading")}</p>;
  }
  return (
    <div className="space-y-6">
      <h1 className="text-center text-2xl font-bold break-words">{t("title", { name: details.client.name })}</h1>
      <dl className="space-y-3 rounded-xl bg-[var(--sg-surface-2)] p-4 text-sm">
        <div>
          <dt className="text-[var(--sg-ink-mute)]">{t("sentTo")}</dt>
          <dd className="font-semibold break-all"><bdi dir="ltr">{redirectHost(details.redirect_uri)}</bdi></dd>
        </div>
        <div>
          <dt className="text-[var(--sg-ink-mute)]">{t("account")}</dt>
          <dd className="font-semibold break-all"><bdi dir="ltr">{details.user.email}</bdi></dd>
        </div>
      </dl>
      <ul className="space-y-2 text-sm">
        <li className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-700" />{t("can")}</li>
        <li className="flex gap-2"><X aria-hidden className="mt-0.5 size-4 shrink-0 text-rose-700" />{t("cannot")}</li>
      </ul>
      {error && <p role="alert" className="text-sm text-rose-700">{t(error)}</p>}
      <div className="flex gap-3">
        <button type="button" disabled={busy} onClick={() => void answer("approveAuthorization")}
          className="min-h-11 flex-1 rounded-full bg-[var(--sg-studio-blue)] px-5 font-semibold text-white disabled:opacity-60">
          {t("approve")}
        </button>
        <button type="button" disabled={busy} onClick={() => void answer("denyAuthorization")}
          className="min-h-11 flex-1 rounded-full border border-[var(--sg-hairline)] bg-white px-5 font-semibold disabled:opacity-60">
          {t("deny")}
        </button>
      </div>
    </div>
  );
}
