"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Copy, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { AgentAddress } from "./AgentAddress";
import { useCopy } from "./use-copy";

const BUTTON_CLASS =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[var(--sg-hairline)] bg-white px-4 font-medium hover:bg-[var(--sg-surface-2)]";

/** Claude's documented link that opens its "Add custom connector" window already filled in. */
function claudeLink(address: string) {
  const params = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "SchoolSync",
    connectorUrl: address,
  });
  return `https://claude.ai/customize/connectors?${params}`;
}

/** The shortest way to connect each AI agent to the teacher's account. */
export function ConnectAgent({ url }: { url: string }) {
  const t = useTranslations("agents");
  const [open, setOpen] = useState<"muse" | "other" | null>(null);
  const message = t("museMessage", { url });
  const { result, field, copy } = useCopy<HTMLTextAreaElement>(message);

  return (
    <section aria-labelledby="connect-agent" className="p-5">
      <h2 id="connect-agent" className="font-semibold">{t("pick")}</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <a href={claudeLink(url)} target="_blank" rel="noopener noreferrer" className={BUTTON_CLASS}>
          Claude
          <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only">{t("newTab")}</span>
        </a>
        <button type="button" className={BUTTON_CLASS}
          onClick={() => {
            setOpen("muse");
            void copy();
          }}>
          Muse
          {result === "copied" ? <Check className="size-4 text-emerald-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
        <button type="button" aria-expanded={open === "other"} className={BUTTON_CLASS}
          onClick={() => setOpen(open === "other" ? null : "other")}>
          {t("other")}
          <ChevronDown className={cn("size-4 transition-transform", open === "other" && "rotate-180")} aria-hidden />
        </button>
      </div>
      <p role="status" className={cn("mt-4 text-sm empty:hidden", result === "copyFailed" && "text-rose-700")}>
        {open === "muse" && t(result === "copyFailed" ? "copyFailed" : "museCopied")}
      </p>
      {open === "muse" && (
        <textarea ref={field} readOnly rows={4} value={message} aria-label={t("museLabel")}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-2 w-full resize-none rounded-lg border border-[var(--sg-hairline)] bg-[var(--sg-surface-2)] p-3 text-sm" />
      )}
      {open === "other" && <AgentAddress url={url} />}
    </section>
  );
}
