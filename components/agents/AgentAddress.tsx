"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";

/** The address a teacher pastes into their AI agent. */
export function AgentAddress({ url }: { url: string }) {
  const t = useTranslations("agents");
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="p-5">
      <label htmlFor="agent-address" className="font-semibold">{t("addressLabel")}</label>
      <p id="agent-address-hint" className="mt-1 text-sm text-[var(--sg-ink-mute)]">{t("addressHint")}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input id="agent-address" readOnly value={url} dir="ltr" aria-describedby="agent-address-hint"
          onFocus={(event) => event.currentTarget.select()}
          className="h-11 w-full min-w-0 rounded-lg border border-[var(--sg-hairline)] bg-[var(--sg-surface-2)] px-3 font-mono text-sm" />
        <button type="button" onClick={() => void copy()}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--sg-hairline)] bg-white px-4 text-sm font-medium">
          {copied ? <Check className="size-4 text-emerald-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {t(copied ? "copied" : "copy")}
        </button>
      </div>
    </div>
  );
}
