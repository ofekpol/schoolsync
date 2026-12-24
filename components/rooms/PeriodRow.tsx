"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Repeat, UserRound } from "lucide-react";
import type { Cell } from "@/lib/rooms/day";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "./ConfirmButton";

export interface CancelAction {
  question: string;
  label: string;
  extra?: ReactNode;
  /** Runs when the question opens: each cancel starts with "only this date". */
  onAsk: () => void;
  onConfirm: () => Promise<void>;
  /** Set on the first period of a series booking: reopen the form to change the whole series. */
  onEditSeries?: () => void;
}

const ROW = "flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-sm";

function PeriodHeading({ period }: { period: WeekPeriod }) {
  const t = useTranslations("rooms");
  return (
    <span className="w-20 shrink-0">
      <span className="block font-semibold">{t("period", { number: period.period })}</span>
      <span className="text-xs text-neutral-600"><bdi dir="ltr" className="tabular-nums">{period.start}–{period.end}</bdi></span>
    </span>
  );
}

/** One period of the room's day: a checkbox while it can be booked, else what holds it. */
export function PeriodRow({ period, cell, checked, onToggle, cancel, readOnly }: {
  period: WeekPeriod;
  cell: Cell;
  checked: boolean;
  onToggle: () => void;
  cancel: CancelAction | null;
  readOnly: boolean;
}) {
  const t = useTranslations("rooms");
  if (cell.state === "free") {
    if (cell.over || readOnly) {
      return (
        <div className={cn(ROW, "border-neutral-200 bg-neutral-50 text-neutral-600")}>
          <PeriodHeading period={period} />
          <span>{cell.over ? t("over") : t("free")}</span>
        </div>
      );
    }
    return (
      <label className={cn(ROW, "cursor-pointer border-emerald-200 bg-emerald-50/60 transition-colors hover:border-emerald-400 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50")}>
        <input type="checkbox" checked={checked} onChange={onToggle} className="size-4 accent-blue-600" />
        <PeriodHeading period={period} />
        <span className="text-emerald-800">{t("free")}</span>
        {cell.released && <span className="text-xs font-medium text-emerald-700">{t("releasedTag")}</span>}
      </label>
    );
  }
  if (cell.state === "weekly") {
    return (
      <div className={cn(ROW, "border-slate-200 bg-slate-100 text-slate-800")}>
        <PeriodHeading period={period} />
        <Repeat aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 grow">
          <span className="sr-only">{t("weekly")}: </span>
          <span className="font-medium">{cell.label}</span>
          {cell.staffName && <span className="block text-xs text-slate-600">{cell.staffName}</span>}
        </span>
      </div>
    );
  }
  return (
    <div className={cn(ROW, cell.mine ? "border-blue-200 bg-blue-50 text-blue-950" : "border-amber-200 bg-amber-50 text-amber-950")}>
      <PeriodHeading period={period} />
      {cell.mine ? <Check aria-hidden="true" className="size-4 shrink-0" /> : <UserRound aria-hidden="true" className="size-4 shrink-0" />}
      <span className="min-w-0 grow">
        <span className="font-medium">
          {cell.seriesId && <Repeat aria-label={t("seriesTag")} className="me-1 inline size-3.5" />}
          {cell.mine ? t("bookedByMe") : t("bookedBy", { name: cell.staffName })}
        </span>
        {cell.note && <span className="block text-xs opacity-80">{cell.note}</span>}
      </span>
      {cancel?.onEditSeries && (
        <button type="button" onClick={cancel.onEditSeries} className="rounded-md px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100">
          {t("editSeries")}
        </button>
      )}
      {cancel && (
        <ConfirmButton question={cancel.question} confirmLabel={t("cancelYes")} onConfirm={cancel.onConfirm} extra={cancel.extra}
          onAsk={cancel.onAsk}>
          {cancel.label}
        </ConfirmButton>
      )}
    </div>
  );
}
