"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import type { ReviewDraft } from "@/lib/events/draft-review";
import { PublishDraftsResponseSchema, type PublishDraftResult } from "@/lib/validations/events";
import { DraftRow, isReady } from "./DraftRow";

/** Selection belongs to a version: a draft that changed must be looked at and selected again. */
const keyOf = (draft: ReviewDraft) => `${draft.id}:${draft.version}`;

interface Outcome {
  results: PublishDraftResult[];
  /** The drafts as they were on screen when "publish" was pressed. */
  sent: ReviewDraft[];
}

async function requestPublish(drafts: ReviewDraft[]): Promise<PublishDraftResult[] | null> {
  try {
    const response = await fetch("/api/v1/events/publish-drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drafts: drafts.map(({ id, version }) => ({ id, version })) }),
    });
    const parsed = PublishDraftsResponseSchema.safeParse(await response.json());
    return response.ok && parsed.success ? parsed.data.results : null;
  } catch {
    return null;
  }
}

export function DraftReview({ drafts }: { drafts: ReviewDraft[] }) {
  const t = useTranslations("draftReview");
  const router = useRouter();
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [outcome, setOutcome] = useState<Outcome | "request_failed" | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  const busy = sending || refreshing;
  const ready = drafts.filter(isReady);
  const selected = ready.filter((draft) => selection.has(keyOf(draft)));
  const allSelected = ready.length > 0 && selected.length === ready.length;

  function toggle(draft: ReviewDraft) {
    const key = keyOf(draft);
    setSelection((current) => (current.has(key) ? new Set([...current].filter((other) => other !== key)) : new Set([...current, key])));
  }

  async function publish() {
    if (selected.length === 0 || busy) return;
    setSending(true);
    const results = await requestPublish(selected);
    setSending(false);
    setOutcome(results ? { results, sent: selected } : "request_failed");
    setSelection(new Set());
    startRefresh(() => router.refresh());
  }

  const details = outcome !== null && outcome !== "request_failed" ? outcome : null;
  const statusOf = (id: string) => details?.results.find((result) => result.id === id)?.status;
  // Hidden at once, before the refreshed list arrives.
  const listed = drafts.filter((draft) => statusOf(draft.id) !== "published");

  return (
    <main className="mx-auto max-w-4xl px-3 py-6 sm:px-6">
      <div className="sg-card rounded-2xl">
        <header className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-4 sm:px-6">
          {ready.length > 0 && (
            <input
              type="checkbox"
              className="ms-0.5 size-5 shrink-0"
              aria-label={t("selectAll")}
              title={t("selectAll")}
              checked={allSelected}
              ref={(input) => {
                if (input) input.indeterminate = selected.length > 0 && !allSelected;
              }}
              disabled={busy}
              onChange={() => setSelection(allSelected ? new Set() : new Set(ready.map(keyOf)))}
            />
          )}
          <h1 className="flex flex-1 items-center gap-2 text-xl font-bold text-[var(--sg-ink)]">
            {t("title")}
            {listed.length > 0 && (
              <span className="rounded-full bg-[var(--sg-studio-blue-soft)] px-2.5 py-0.5 text-sm font-semibold text-[var(--sg-accent-ink)] tabular-nums">
                {listed.length}
              </span>
            )}
          </h1>
          <Link href="/dashboard" aria-label={t("close")} className="grid size-11 place-items-center rounded-full text-[var(--sg-ink-soft)] hover:bg-[var(--sg-surface-2)] hover:text-[var(--sg-ink)]">
            <X className="size-6" aria-hidden="true" />
          </Link>
        </header>

        <div role="status">
          {outcome === "request_failed" && <Notice tone="error">{t("requestFailed")}</Notice>}
          {details && <OutcomeNotice outcome={details} />}
        </div>

        {listed.length === 0 ? (
          <p className="px-6 py-12 text-center text-[var(--sg-ink-mute)]">{t("empty")}</p>
        ) : (
          <>
            <ul className="divide-y divide-black/[0.06]">
              {listed.map((draft) => {
                const status = statusOf(draft.id);
                return (
                  <DraftRow
                    key={draft.id}
                    draft={draft}
                    selected={selection.has(keyOf(draft))}
                    disabled={busy}
                    onToggle={() => toggle(draft)}
                    failure={status}
                    before={status === "changed" ? details?.sent.find((sent) => sent.id === draft.id) : undefined}
                  />
                );
              })}
            </ul>
            <footer className="sticky bottom-0 flex items-center justify-between gap-3 rounded-b-2xl border-t border-black/[0.1] bg-[var(--sg-surface)] px-4 py-3 sm:px-6">
              <span className="text-sm text-[var(--sg-ink-mute)] tabular-nums">{t("selected", { count: selected.length })}</span>
              <button type="button" onClick={publish} disabled={busy || selected.length === 0} className="sg-button-primary sg-press min-h-12 rounded-[14px] px-5 font-bold disabled:opacity-50 sm:px-7">
                {sending ? t("publishing") : t("publish", { count: selected.length })}
              </button>
            </footer>
          </>
        )}
      </div>
    </main>
  );
}

function OutcomeNotice({ outcome: { results, sent } }: { outcome: Outcome }) {
  const t = useTranslations("draftReview");
  const published = results.filter((result) => result.status === "published").length;
  const failed = results.length - published;
  // These left the list, so their reason has no row to appear on.
  const gone = results.filter((result) => result.status === "gone").map((result) => sent.find((draft) => draft.id === result.id)?.title);
  return (
    <>
      {published > 0 && <Notice tone="success">{t("published", { count: published })}</Notice>}
      {failed > 0 && (
        <Notice tone="error">
          {t("notPublished", { count: failed })}
          {gone.length > 0 && ` · ${t("results.gone")}: ${gone.join(", ")}`}
        </Notice>
      )}
    </>
  );
}

function Notice({ tone, children }: { tone: "success" | "error"; children: React.ReactNode }) {
  const Icon = tone === "success" ? CircleCheck : CircleAlert;
  return (
    <p className={`flex items-start gap-2 px-4 py-3 text-sm font-medium sm:px-6 ${tone === "success" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
