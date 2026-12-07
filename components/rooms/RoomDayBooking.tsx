"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Repeat, UserRound } from "lucide-react";
import type { Cell } from "@/lib/rooms/day";
import type { BookSeriesResult, SeriesRule } from "@/lib/rooms/series";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { withStartDay, type WeeklyRule } from "@/lib/recurrence";
import { cn } from "@/lib/utils";
import { RecurrenceFields } from "@/components/recurrence/RecurrenceFields";
import { ScopeChoice, type SeriesScope } from "@/components/recurrence/ScopeChoice";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";
import { SeriesResult } from "./SeriesResult";

interface Props {
  roomId: string;
  roomName: string;
  date: string;
  dateLabel: string;
  periods: WeekPeriod[];
  cells: Cell[];
  initialPeriod?: number;
  canManage: boolean;
  readOnly: boolean;
  /** After a booking or a cancel succeeds; defaults to refreshing the server page. */
  onChanged?: () => void | Promise<void>;
  /** Latest end date of a weekly repeat; null or missing hides the repeat option. */
  maxRepeatUntil?: string | null;
}

type Status = { kind: "ok" | "error"; text: string } | null;
type Span = { first: number; last: number };

const isConsecutive = (sorted: number[]) => sorted.every((p, i) => i === 0 || p === sorted[i - 1] + 1);

/** First and last period of every booking group on this day. */
function groupSpans(cells: Cell[]): Map<string, Span> {
  const spans = new Map<string, Span>();
  for (const cell of cells) {
    if (cell.state !== "booked") continue;
    const span = spans.get(cell.groupId);
    spans.set(cell.groupId, span ? { first: span.first, last: cell.period } : { first: cell.period, last: cell.period });
  }
  return spans;
}

/** While a series is edited, its own periods on this date count as free so they can be picked again. */
function cellsForEdit(cells: Cell[], seriesId: string | null): Cell[] {
  if (!seriesId) return cells;
  return cells.map((c) =>
    c.state === "booked" && c.seriesId === seriesId ? { period: c.period, state: "free", released: false, over: c.over } : c,
  );
}

/** One room's periods on one date: tick free periods in a row and book them (once or weekly); cancel what you may. */
export function RoomDayBooking({
  roomId, roomName, date, dateLabel, periods, cells: dayCells, initialPeriod, canManage, readOnly, onChanged, maxRepeatUntil,
}: Props) {
  const t = useTranslations("rooms");
  const router = useRouter();
  const [recurrence, setRecurrence] = useState<WeeklyRule | null>(null);
  const [scope, setScope] = useState<SeriesScope>("one");
  const [editing, setEditing] = useState<string | null>(null);
  const [seriesResult, setSeriesResult] = useState<Omit<BookSeriesResult, "seriesId"> | null>(null);
  const cells = cellsForEdit(dayCells, editing);
  const startsFree = cells.some((c) => c.period === initialPeriod && c.state === "free" && !c.over);
  const [picked, setPicked] = useState<number[]>(startsFree && initialPeriod ? [initialPeriod] : []);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const bookable = !readOnly && cells.some((c) => c.state === "free" && !c.over);
  const sorted = [...picked].sort((a, b) => a - b);
  const valid = sorted.length > 0 && isConsecutive(sorted);
  const spans = groupSpans(cells);
  const timesOf = (n: number) => periods.find((p) => p.period === n)!;
  const range = (span: Span) => t("periodRange", { first: span.first, last: span.last, count: span.last - span.first + 1 });

  async function send(url: string, method: string, body: unknown, okText: string): Promise<void> {
    setBusy(true);
    setStatus(null);
    setSeriesResult(null);
    const result = await roomsFetch<Partial<BookSeriesResult>>(url, method, body);
    if (result.ok) await (onChanged ? onChanged() : router.refresh());
    setBusy(false);
    // The row that was acted on may disappear, so the outcome takes focus.
    requestAnimationFrame(() => statusRef.current?.focus());
    if (!result.ok) return setStatus({ kind: "error", text: t(`errors.${result.error}`) });
    setPicked([]);
    setNote("");
    setRecurrence(null);
    setEditing(null);
    setScope("one");
    const { booked, skipped } = result.data ?? {};
    if (booked && skipped) setSeriesResult({ booked, skipped });
    setStatus({ kind: "ok", text: okText });
  }

  function book(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const rule = recurrence ? withStartDay(recurrence, date) : undefined;
    if (editing && rule) {
      void send(`/api/v1/rooms/series/${editing}`, "PUT", { date, periods: sorted, note, recurrence: rule }, t("seriesUpdatedOk"));
    } else {
      void send("/api/v1/rooms/bookings", "POST", { roomId, date, periods: sorted, note, recurrence: rule }, t("bookedOk"));
    }
  }

  /** Loads the series' rule into the form; saving rebooks the series from this date on. */
  async function startEdit(seriesId: string) {
    setStatus(null);
    const result = await roomsFetch<SeriesRule>(`/api/v1/rooms/series/${seriesId}`, "GET");
    if (!result.ok) return setStatus({ kind: "error", text: t(`errors.${result.error}`) });
    const { periods: seriesPeriods, note: seriesNote, days, intervalWeeks, until } = result.data;
    setEditing(seriesId);
    setPicked(seriesPeriods);
    setNote(seriesNote ?? "");
    setRecurrence({ days, intervalWeeks, until });
  }

  function stopEdit() {
    setEditing(null);
    setPicked([]);
    setNote("");
    setRecurrence(null);
  }

  function toggle(period: number) {
    setStatus(null);
    setPicked((current) => (current.includes(period) ? current.filter((p) => p !== period) : [...current, period]));
  }

  const summary = valid
    ? t("summary", {
        room: roomName,
        date: dateLabel,
        periods: range({ first: sorted[0], last: sorted.at(-1)! }),
        // Isolated so the time range reads left to right inside the Hebrew sentence.
        times: `⁦${timesOf(sorted[0]).start}–${timesOf(sorted.at(-1)!).end}⁩`,
      })
    : null;

  const cancelFor = (cell: Cell): CancelAction | null => {
    if (cell.state !== "booked" || cell.over || readOnly || !(cell.mine || canManage)) return null;
    const span = spans.get(cell.groupId)!;
    if (span.first !== cell.period) return null;
    return {
      question: cell.mine
        ? t("cancelQuestionMine", { room: roomName, periods: range(span) })
        : t("cancelQuestionOther", { name: cell.staffName, periods: range(span) }),
      label: cell.mine ? t("cancelMineRange", { periods: range(span) }) : t("cancelBooking", { name: cell.staffName, periods: range(span) }),
      extra: cell.seriesId ? <ScopeChoice value={scope} onChange={setScope} /> : undefined,
      onAsk: () => setScope("one"),
      onConfirm: () =>
        send(
          `/api/v1/rooms/bookings/${cell.groupId}${cell.seriesId && scope === "series" ? "?scope=series" : ""}`,
          "DELETE", undefined, t("canceledOk"),
        ),
      onEditSeries: cell.seriesId && !editing ? () => void startEdit(cell.seriesId!) : undefined,
    };
  };

  return (
    <form onSubmit={book} className="space-y-4">
      <fieldset className="space-y-1.5" disabled={busy}>
        <legend className="mb-2 text-sm font-medium text-neutral-700">{readOnly ? t("dayTitle") : t("pickPeriods")}</legend>
        {periods.map((p) => {
          const cell = cells.find((c) => c.period === p.period)!;
          return (
            <PeriodRow key={p.period} period={p} cell={cell} checked={picked.includes(p.period)} onToggle={() => toggle(p.period)}
              cancel={cancelFor(cell)} readOnly={readOnly} />
          );
        })}
      </fieldset>
      <p ref={statusRef} tabIndex={-1} role={status?.kind === "error" ? "alert" : "status"}
        className={cn("rounded-lg text-sm outline-none empty:hidden", status?.kind === "error" ? "bg-red-50 p-2.5 text-red-800" : "bg-emerald-50 p-2.5 text-emerald-900")}>
        {status?.text}
      </p>
      {seriesResult && <SeriesResult booked={seriesResult.booked} skipped={seriesResult.skipped} />}
      {!bookable && !readOnly && <p className="text-sm text-neutral-600">{t("nothingToBook")}</p>}
      {bookable && (
        <div className="sticky bottom-0 -mx-4 space-y-3 border-t border-neutral-200 bg-white/95 px-4 pb-1 pt-3 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <label className="block text-sm text-neutral-700">
            {t("note")}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
              className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-neutral-900" />
          </label>
          {maxRepeatUntil && (
            <RecurrenceFields startDate={date} maxUntil={maxRepeatUntil} value={recurrence}
              onChange={(rule) => setRecurrence(editing && !rule ? recurrence : rule)} />
          )}
          <p className="min-h-5 text-sm text-neutral-700" aria-live="polite">
            {summary ?? (sorted.length > 0 ? <span className="text-red-700">{t("notConsecutive")}</span> : t("pickHint"))}
          </p>
          <button type="submit" disabled={busy || !valid}
            className="sg-button-primary h-10 w-full rounded-lg text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100">
            {busy ? t("booking") : editing ? t("saveSeries") : t("book")}
          </button>
          {editing && (
            <button type="button" onClick={stopEdit} className="h-9 w-full rounded-lg text-sm text-neutral-700 hover:bg-neutral-100">
              {t("cancelEditSeries")}
            </button>
          )}
        </div>
      )}
    </form>
  );
}

interface CancelAction {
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

function PeriodRow({ period, cell, checked, onToggle, cancel, readOnly }: {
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
