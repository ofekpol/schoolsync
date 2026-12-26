"use client";

import Link from "next/link";
import { CalendarDays, CircleAlert, Clock, Pencil, TriangleAlert, UserRound, UsersRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReviewConflict, ReviewDraft } from "@/lib/events/draft-review";
import type { PublishDraftResult } from "@/lib/validations/events";
import { formatCalendarDate } from "@/lib/datetime";
import { formatGradeLabel } from "@/lib/grades";
import { cn } from "@/lib/utils";

const MAX_CONFLICTS = 3;

export function isReady(draft: ReviewDraft): boolean {
  return draft.missing.length === 0 && draft.allowed;
}

function dateText(times: Pick<ReviewDraft, "startDate" | "endDate">, locale: string): string {
  const start = formatCalendarDate(times.startDate, locale, true);
  return times.startDate === times.endDate ? start : `${start} – ${formatCalendarDate(times.endDate, locale, true)}`;
}

function gradesText(grades: number[]): string {
  return grades.map(formatGradeLabel).join(", ");
}

interface Props {
  draft: ReviewDraft;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
  /** Why the last attempt did not publish this draft. */
  failure?: PublishDraftResult["status"];
  /** The draft as it was on screen before someone changed it; differences are marked. */
  before?: ReviewDraft;
}

export function DraftRow({ draft, selected, disabled, onToggle, failure, before }: Props) {
  const t = useTranslations("draftReview");
  const tc = useTranslations("common");
  const locale = useLocale();
  const ready = isReady(draft);
  const title = draft.title.trim() || tc("unnamed");
  const time = (times: ReviewDraft) => (times.allDay ? t("allDay") : `${times.startTime}–${times.endTime}`);
  const mark = (read: (value: ReviewDraft) => string | null) =>
    before && (read(before) ?? "") !== (read(draft) ?? "") ? "rounded bg-amber-100 px-1.5 text-amber-950" : undefined;

  return (
    <li className={cn("flex items-start gap-3 px-4 py-4 sm:px-6", selected && "bg-[var(--sg-studio-blue-soft)]")}>
      <span className="grid size-6 shrink-0 place-items-center">
        {ready && (
          <input type="checkbox" className="size-5" checked={selected} disabled={disabled} onChange={onToggle} aria-label={title} />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="font-semibold break-words text-[var(--sg-ink)]"><span className={mark((d) => d.title)}>{title}</span></p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--sg-ink-mute)] tabular-nums">
          {!draft.missing.includes("time") && (
            <>
              <Detail icon={CalendarDays} className={mark((d) => dateText(d, locale))}>{dateText(draft, locale)}</Detail>
              <Detail icon={Clock} className={mark(time)}><bdi>{time(draft)}</bdi></Detail>
            </>
          )}
          {draft.grades.length > 0 && (
            <Detail icon={UsersRound} className={mark((d) => gradesText(d.grades))}>{gradesText(draft.grades)}</Detail>
          )}
          <span className={cn("inline-flex items-center gap-1.5", mark((d) => d.eventType.id))}>
            <span aria-hidden="true" className="grid size-5 place-items-center rounded-full text-[10px] font-bold text-white" style={{ backgroundColor: draft.eventType.colorHex }}>
              {draft.eventType.glyph}
            </span>
            {draft.eventType.labelHe}
          </span>
          {(draft.responsible || before?.responsible) && (
            <Detail icon={UserRound} className={mark((d) => d.responsible)}>{draft.responsible || "—"}</Detail>
          )}
        </div>
        {(draft.description || before?.description) && (
          <p className="text-sm break-words whitespace-pre-line text-[var(--sg-ink-mute)]">
            <span className={mark((d) => d.description)}>{draft.description || "—"}</span>
          </p>
        )}
        <Conflicts conflicts={draft.conflicts} sameDay={draft.startDate} />
        {draft.missing.length > 0 && (
          <Problem>{t("missing", { fields: draft.missing.map((field) => t(`fields.${field}`)).join(", ") })}</Problem>
        )}
        {!draft.allowed && <Problem>{t("noPermission")}</Problem>}
        {failure && failure !== "published" && ready && <Problem>{t(`results.${failure}`)}</Problem>}
      </div>
      <Link
        href={`/events/new?resumeId=${draft.id}&from=drafts`}
        aria-label={t(ready ? "editNamed" : "completeNamed", { title })}
        className="sg-press inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-black/[0.12] bg-white px-3 text-sm font-medium text-[var(--sg-ink)] hover:bg-[var(--sg-surface-2)]"
      >
        <Pencil className="size-4" aria-hidden="true" />
        {!ready && t("complete")}
      </Link>
    </li>
  );
}

function Detail({ icon: Icon, className, children }: { icon: typeof Clock; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-sm font-medium text-red-700">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

function Conflicts({ conflicts, sameDay }: { conflicts: ReviewConflict[]; sameDay: string }) {
  const t = useTranslations("draftReview");
  const locale = useLocale();
  if (conflicts.length === 0) return null;
  const describe = (conflict: ReviewConflict) =>
    [
      conflict.isDraft ? `${conflict.title} (${t("draft")})` : conflict.title,
      conflict.startDate === sameDay && conflict.endDate === sameDay ? null : dateText(conflict, locale),
      conflict.allDay ? t("allDay") : `\u2068${conflict.startTime}–${conflict.endTime}\u2069`,
      gradesText(conflict.grades),
    ].filter(Boolean).join(" · ");
  const hidden = conflicts.length - MAX_CONFLICTS;
  return (
    <ul className="space-y-1 text-sm text-amber-800">
      {conflicts.slice(0, MAX_CONFLICTS).map((conflict) => (
        <li key={conflict.id} className="flex items-start gap-1.5">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{t(conflict.kind, { event: describe(conflict) })}</span>
        </li>
      ))}
      {hidden > 0 && <li className="ps-[22px]">{t("moreConflicts", { count: hidden })}</li>}
    </ul>
  );
}
