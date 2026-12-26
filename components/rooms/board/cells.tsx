"use client";

import { useTranslations } from "next-intl";
import { Check, Plus, Repeat, UserRound } from "lucide-react";
import type { Cell } from "@/lib/rooms/day";
import type { CellSpan } from "@/lib/rooms/spans";
import { cn } from "@/lib/utils";

type T = ReturnType<typeof useTranslations<"rooms">>;

/** One look per state, readable without colour: each also carries a word or a glyph. */
function spanTone(cell: Cell): string {
  if (cell.state === "free") {
    return cell.over
      ? "border-transparent bg-neutral-100/80 text-neutral-600"
      : "border-dashed border-emerald-300 bg-white/70 text-emerald-700 hover:border-solid hover:border-emerald-500 hover:bg-emerald-50";
  }
  if (cell.state === "weekly") {
    return cell.over
      ? "border-neutral-200 bg-neutral-100 text-neutral-600"
      : "border-slate-300 bg-slate-100 text-slate-800 hover:border-slate-500";
  }
  if (cell.mine) {
    return cell.over
      ? "border-blue-200 bg-blue-50 text-blue-900"
      : "border-blue-700 bg-blue-600 text-white shadow-[0_4px_12px_rgb(37_99_235/25%)] hover:bg-blue-700";
  }
  return cell.over
    ? "border-neutral-200 bg-neutral-100 text-neutral-600"
    : "border-amber-300 bg-amber-100 text-amber-950 hover:border-amber-500";
}

/** "שיעור 3" or "שיעורים 3–4". */
function spanPeriods(span: CellSpan, t: T): string {
  return t("periodRange", { first: span.first, last: span.last, count: span.last - span.first + 1 });
}

const withDetail = (label: string, detail: string | null) => (detail ? `${label}, ${detail}` : label);

/** The full sentence a screen reader hears for a span. */
export function spanLabel(span: CellSpan, room: string, t: T): string {
  const cell = span.cells[0];
  const periods = spanPeriods(span, t);
  if (cell.state === "free") {
    if (cell.over) return t("board.cellOver", { room, periods });
    return t(cell.released ? "board.cellFreeReleased" : "board.cellFree", { room, periods });
  }
  if (cell.state === "weekly") return withDetail(t("board.cellWeekly", { room, periods, label: cell.label }), cell.staffName);
  if (cell.mine) return withDetail(withDetail(t("board.cellMine", { room, periods }), cell.seriesId ? t("seriesTag") : null), cell.note);
  return withDetail(t("board.cellBooked", { room, periods, name: cell.staffName }), cell.note);
}

const ICON = "size-3.5 shrink-0";

/** What a span shows inside the desktop grid. */
export function SpanBody({ cell, t }: { cell: Cell; t: T }) {
  if (cell.state === "free") {
    if (cell.over) return <span className="text-xs">{t("over")}</span>;
    return (
      <>
        <span className="flex items-center gap-1 text-xs font-medium">
          <span className="group-hover:hidden">{t("free")}</span>
          <span className="hidden items-center gap-0.5 group-hover:flex"><Plus aria-hidden="true" className={ICON} />{t("book")}</span>
        </span>
        {cell.released && <span className="text-[11px] font-medium text-emerald-700">{t("releasedTag")}</span>}
      </>
    );
  }
  if (cell.state === "weekly") {
    return (
      <>
        <span className="flex max-w-full min-w-0 items-center gap-1 font-semibold">
          <Repeat aria-hidden="true" className={ICON} />
          <span className="truncate">{cell.label}</span>
        </span>
        {cell.staffName && <span className="max-w-full truncate text-xs opacity-80">{cell.staffName}</span>}
      </>
    );
  }
  return (
    <>
      <span className="flex max-w-full min-w-0 items-center gap-1 font-semibold">
        {cell.mine ? <Check aria-hidden="true" className={ICON} /> : <UserRound aria-hidden="true" className={ICON} />}
        <span className="truncate">{cell.mine ? t("mine") : cell.staffName}</span>
        {cell.mine && cell.seriesId && <Repeat aria-hidden="true" className={ICON} />}
      </span>
      {cell.note && <span className="max-w-full truncate text-xs opacity-85">{cell.note}</span>}
    </>
  );
}

/** The glyph a mobile mini-cell carries next to its period number. */
export function SpanGlyph({ cell }: { cell: Cell }) {
  if (cell.state === "weekly") return <Repeat aria-hidden="true" className="size-3" />;
  if (cell.state === "booked") {
    const Who = cell.mine ? Check : UserRound;
    return (
      <span className="flex items-center">
        <Who aria-hidden="true" className="size-3" />
        {cell.mine && cell.seriesId && <Repeat aria-hidden="true" className="size-3" />}
      </span>
    );
  }
  return null;
}

const SPAN_BASE =
  "group flex size-full min-h-14 flex-col items-start justify-center gap-0.5 overflow-hidden rounded-lg border px-2.5 py-1.5 text-start text-sm leading-tight transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] disabled:cursor-default disabled:active:scale-100 motion-reduce:transition-none";

export const spanClass = (cell: Cell) => cn(SPAN_BASE, spanTone(cell));
