"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Cell } from "@/lib/rooms/day";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";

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

/** One room's periods on one date: tick free periods in a row and book them; cancel bookings you may cancel. */
export function RoomDayBooking({ roomId, roomName, date, dateLabel, periods, cells, initialPeriod, canManage, readOnly }: Props) {
  const t = useTranslations("rooms");
  const router = useRouter();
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
    const result = await roomsFetch(url, method, body);
    setBusy(false);
    // The row that was acted on may disappear, so the outcome takes focus.
    requestAnimationFrame(() => statusRef.current?.focus());
    if (!result.ok) return setStatus({ kind: "error", text: t(`errors.${result.error}`) });
    setPicked([]);
    setNote("");
    setStatus({ kind: "ok", text: okText });
    router.refresh();
  }

  function book(event: FormEvent) {
    event.preventDefault();
    if (valid) void send("/api/v1/rooms/bookings", "POST", { roomId, date, periods: sorted, note }, t("bookedOk"));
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

  return (
    <form onSubmit={book} className="space-y-4">
      <fieldset className="space-y-2" disabled={busy}>
        <legend className="mb-1 text-sm font-medium">{readOnly ? t("dayTitle") : t("pickPeriods")}</legend>
        {periods.map((p) => {
          const cell = cells.find((c) => c.period === p.period)!;
          const span = cell.state === "booked" ? spans.get(cell.groupId)! : null;
          return (
            <PeriodRow key={p.period} period={p} cell={cell} checked={picked.includes(p.period)} onToggle={() => toggle(p.period)}
              cancel={span && span.first === p.period && !cell.over && cell.state === "booked" && !readOnly && (cell.mine || canManage)
                ? { question: cell.mine
                    ? t("cancelQuestionMine", { room: roomName, periods: range(span) })
                    : t("cancelQuestionOther", { name: cell.staffName, periods: range(span) }),
                  label: cell.mine ? t("cancelMineRange", { periods: range(span) }) : t("cancelBooking", { name: cell.staffName, periods: range(span) }),
                  onConfirm: () => send(`/api/v1/rooms/bookings/${cell.groupId}`, "DELETE", undefined, t("canceledOk")) }
                : null}
              readOnly={readOnly} />
          );
        })}
      </fieldset>
      {!bookable && !readOnly && <p className="text-sm text-neutral-600">{t("nothingToBook")}</p>}
      {bookable && (
        <div className="sg-card space-y-3 rounded-xl p-3">
          <label className="block text-sm">
            {t("note")}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5" />
          </label>
          <p className="min-h-5 text-sm text-neutral-700" aria-live="polite">
            {summary ?? (sorted.length > 0 ? <span className="text-red-700">{t("notConsecutive")}</span> : t("pickHint"))}
          </p>
          <button type="submit" disabled={busy || !valid} className="sg-button-primary rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
            {busy ? t("booking") : t("book")}
          </button>
        </div>
      )}
      <p ref={statusRef} tabIndex={-1} role={status?.kind === "error" ? "alert" : "status"} className={cn("text-sm outline-none", status?.kind === "error" ? "text-red-700" : "text-emerald-800")}>
        {status?.text}
      </p>
    </form>
  );
}

interface CancelAction {
  question: string;
  label: string;
  onConfirm: () => Promise<void>;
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
  const heading = (
    <span className="w-24 shrink-0">
      <span className="block font-medium">{t("period", { number: period.period })}</span>
      <span className="text-xs text-neutral-500"><bdi dir="ltr" className="tabular-nums">{period.start}–{period.end}</bdi></span>
    </span>
  );
  const row = "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm";
  if (cell.state === "free") {
    if (cell.over || readOnly) {
      return (
        <div className={cn(row, "border-neutral-200 bg-neutral-50 text-neutral-500")}>
          {heading}
          <span>{cell.over ? t("over") : t("free")}</span>
        </div>
      );
    }
    return (
      <label className={cn(row, "cursor-pointer border-emerald-200 bg-emerald-50 has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50")}>
        <input type="checkbox" checked={checked} onChange={onToggle} className="size-4 accent-blue-600" />
        {heading}
        <span className="text-emerald-900">{t("free")}</span>
        {cell.released && <span className="rounded bg-emerald-700 px-1 text-[10px] font-semibold text-white">{t("releasedTag")}</span>}
      </label>
    );
  }
  if (cell.state === "weekly") {
    return (
      <div className={cn(row, "border-neutral-300 bg-neutral-100")}>
        {heading}
        <span className="rounded bg-neutral-700 px-1 text-[10px] font-semibold text-white">{t("weekly")}</span>
        <span>{cell.label}{cell.staffName && ` · ${cell.staffName}`}</span>
      </div>
    );
  }
  return (
    <div className={cn(row, cell.mine ? "border-violet-300 bg-violet-100" : "border-amber-200 bg-amber-50")}>
      {heading}
      <span className="min-w-0 grow">
        <span className="font-medium">{cell.mine ? t("bookedByMe") : t("bookedBy", { name: cell.staffName })}</span>
        {cell.note && <span className="block text-xs text-neutral-600">{cell.note}</span>}
      </span>
      {cancel && (
        <ConfirmButton question={cancel.question} confirmLabel={t("cancelYes")} onConfirm={cancel.onConfirm}>
          {cancel.label}
        </ConfirmButton>
      )}
    </div>
  );
}
