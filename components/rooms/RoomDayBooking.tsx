"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Cell } from "@/lib/rooms/day";
import type { BookSeriesResult, SeriesRule } from "@/lib/rooms/series";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { withStartDay, type WeeklyRule } from "@/lib/recurrence";
import { cn } from "@/lib/utils";
import { RecurrenceFields } from "@/components/recurrence/RecurrenceFields";
import { ScopeChoice } from "@/components/recurrence/ScopeChoice";
import type { BookingOutcome } from "./BookingNotice";
import { useDayName } from "./day-names";
import { useShortDate } from "./error-text";
import { PeriodRow, type CancelAction } from "./PeriodRow";
import { roomsFetch } from "./rooms-api";
import { SeriesPreviewLine } from "./SeriesPreviewLine";
import { useSeriesPreview } from "./use-series-preview";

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
  /** The day is not what was drawn: something was booked or canceled, here or by someone else. */
  onChanged: () => Promise<void>;
  /** After a booking succeeds: the panel closes and shows the outcome itself. */
  onBooked: (outcome: BookingOutcome) => void;
  /** An edit of a booking or a series started or ended. */
  onEditing: (editing: EditInfo | null) => void;
  /** Latest end date of a weekly repeat; null or missing hides the repeat option. */
  maxRepeatUntil?: string | null;
}

export interface EditInfo {
  kind: "booking" | "series";
  /** Whose it is, when it is not the caller's. */
  owner: string | null;
  /** One date of a series is being changed: the others stay as they are. */
  oneDate?: boolean;
}

interface Edit {
  kind: EditInfo["kind"];
  /** The series, or the booking group. */
  id: string;
  /** The form as it was loaded: saving waits for a change. */
  original: string;
  /** The loaded periods and note, to say what a later date differs in. */
  periods: number[];
  note: string | null;
  later: SeriesRule["later"];
}

const formKey = (periods: number[], note: string | null, rule: WeeklyRule | null) => JSON.stringify([periods, note?.trim() ?? "", rule]);

type Status = { kind: "ok" | "error"; text: string } | null;
type CancelScope = "one" | "following" | "series";
type Span = { first: number; last: number };

/** Errors that mean the drawn day is out of date. */
const OUTDATED = new Set(["slot_taken", "nothing_free", "period_over", "not_in_week"]);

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

/** While a booking or series is edited, its own periods on this date count as free so they can be picked again. */
function cellsForEdit(cells: Cell[], editing: Pick<Edit, "kind" | "id"> | null): Cell[] {
  if (!editing) return cells;
  return cells.map((c) =>
    c.state === "booked" && (editing.kind === "series" ? c.seriesId : c.groupId) === editing.id ? { period: c.period, state: "free", released: false, over: c.over } : c,
  );
}

/** One room's periods on one date: tick free periods in a row and book them (once or weekly); cancel what you may. */
export function RoomDayBooking({
  roomId, roomName, date, dateLabel, periods, cells: dayCells, initialPeriod, canManage, readOnly, onChanged, onBooked, onEditing, maxRepeatUntil,
}: Props) {
  const t = useTranslations("rooms");
  const tr = useTranslations("recurrence");
  const locale = useLocale();
  const dayName = useDayName(locale);
  const shortDate = useShortDate();
  const [recurrence, setRecurrence] = useState<WeeklyRule | null>(null);
  const [scope, setScope] = useState<CancelScope>("one");
  const [editing, setEditing] = useState<Edit | null>(null);
  /** Dates of the edited series that were canceled on their own, so the count leaves them out. */
  const [canceledDates, setCanceledDates] = useState<string[]>([]);
  const cells = cellsForEdit(dayCells, editing);
  const startsFree = cells.some((c) => c.period === initialPeriod && c.state === "free" && !c.over);
  const [picked, setPicked] = useState<number[]>(startsFree && initialPeriod ? [initialPeriod] : []);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** What takes the focus once an edit has opened or closed, since the pressed button is gone. */
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    // A series edit starts at the top, where the repeat settings are.
    if (focusNext.current) formRef.current?.querySelector<HTMLElement>(focusNext.current)?.focus({ preventScroll: editing?.kind === "series" });
    focusNext.current = null;
  }, [editing]);
  // What was acted on may disappear, so the message about it takes focus once it is drawn.
  useEffect(() => {
    if (status) statusRef.current?.focus();
  }, [status]);
  const bookable = !readOnly && cells.some((c) => c.state === "free" && !c.over);
  // A period someone took meanwhile drops out of what will be booked. One that ended stays in a series edit: it still applies to later dates.
  const sorted = picked.filter((n) => cells.some((c) => c.period === n && c.state === "free" && (editing?.kind === "series" || !c.over))).sort((a, b) => a - b);
  const valid = sorted.length > 0 && isConsecutive(sorted);
  const preview = useSeriesPreview(
    valid && recurrence?.until
      ? { roomId, date, periods: sorted, recurrence: withStartDay(recurrence, date), seriesId: editing?.id }
      : null,
    dayCells,
  );
  const changed = !editing || formKey(sorted, note, recurrence && withStartDay(recurrence, date)) !== editing.original;
  const spans = groupSpans(cells);
  const timesOf = (n: number) => periods.find((p) => p.period === n)!;
  const range = (span: Span) => t("periodRange", { first: span.first, last: span.last, count: span.last - span.first + 1 });

  /** Sends a change and refreshes the day; a failure is shown above the button. Null when it failed. */
  async function send(url: string, method: string, body?: unknown): Promise<Partial<BookSeriesResult> | null> {
    setBusy(true);
    setStatus(null);
    const result = await roomsFetch<Partial<BookSeriesResult> | null>(url, method, body);
    if (result.ok || OUTDATED.has(result.error)) await onChanged();
    setBusy(false);
    if (result.ok) return result.data ?? {};
    setStatus({ kind: "error", text: t(`errors.${result.error}`) });
    return null;
  }

  async function book(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const rule = recurrence ? withStartDay(recurrence, date) : undefined;
    const data = !editing
      ? await send("/api/v1/rooms/bookings", "POST", { roomId, date, periods: sorted, note, recurrence: rule })
      : editing.kind === "series"
        ? await send(`/api/v1/rooms/series/${editing.id}`, "PUT", { date, periods: sorted, note, recurrence: rule })
        : await send(`/api/v1/rooms/bookings/${editing.id}`, "PATCH", { periods: sorted, note });
    if (!data) return;
    const { booked, skipped } = data;
    const done: BookingOutcome = {
      text: t(!editing ? "bookedOk" : editing.kind === "series" ? "seriesUpdatedOk" : "bookingUpdatedOk"),
      detail: summary ?? undefined,
      ...(booked && skipped && { series: { booked, skipped } }),
    };
    stopEdit();
    onBooked(done);
  }

  async function cancel(groupId: string, inSeries: boolean) {
    const query = inSeries && scope !== "one" ? `?scope=${scope}` : "";
    if (!(await send(`/api/v1/rooms/bookings/${groupId}${query}`, "DELETE"))) return;
    stopEdit();
    setStatus({ kind: "ok", text: t(query ? `scope.${scope}Ok` : "canceledOk") });
  }

  /** Loads the series' rule into the form, as it stands on this date; saving rebooks the series from this date on. */
  async function startSeriesEdit(seriesId: string, owner: string | null) {
    setStatus(null);
    const result = await roomsFetch<SeriesRule>(`/api/v1/rooms/series/${seriesId}?date=${date}`, "GET");
    if (!result.ok) return setStatus({ kind: "error", text: t(`errors.${result.error}`) });
    const { periods: seriesPeriods, note: seriesNote, days, intervalWeeks, until, canceledDates: canceled, later } = result.data;
    const rule = { days, intervalWeeks, until };
    openEdit({ kind: "series", id: seriesId, later, periods: seriesPeriods, note: seriesNote, original: formKey(seriesPeriods, seriesNote, withStartDay(rule, date)) }, owner);
    setCanceledDates(canceled);
    setPicked(seriesPeriods);
    setNote(seriesNote ?? "");
    setRecurrence(rule);
  }

  function startBookingEdit(groupId: string, owner: string | null) {
    const own = dayCells.flatMap((c) => (c.state === "booked" && c.groupId === groupId ? [c] : []));
    const ownPeriods = own.map((c) => c.period);
    setStatus(null);
    openEdit({ kind: "booking", id: groupId, later: null, periods: ownPeriods, note: own[0].note, original: formKey(ownPeriods, own[0].note, null) }, owner, Boolean(own[0].seriesId));
    setPicked(ownPeriods);
    setNote(own[0].note ?? "");
    setRecurrence(null);
  }

  function openEdit(edit: Edit, owner: string | null, oneDate = false) {
    focusNext.current = "input[data-period]:checked";
    setEditing(edit);
    onEditing({ kind: edit.kind, owner, oneDate });
  }

  function stopEdit() {
    setEditing(null);
    setCanceledDates([]);
    setPicked([]);
    setNote("");
    setRecurrence(null);
    onEditing(null);
  }

  function abandonEdit() {
    setStatus(null);
    focusNext.current = `[data-edit="${editing?.kind}"]`;
    stopEdit();
  }

  function toggle(period: number) {
    setStatus(null);
    setPicked((current) => (current.includes(period) ? current.filter((p) => p !== period) : [...current, period]));
  }

  /** "יום ראשון ויום שלישי, כל שבוע, עד 20 ביוני"; just the date without a (complete) repeat. */
  function whenText(): string {
    if (!recurrence?.until) return dateLabel;
    const { days, intervalWeeks, until } = withStartDay(recurrence, date);
    return t("repeats", {
      days: new Intl.ListFormat(locale).format(days.map(dayName)),
      weeks: tr("weeks", { count: intervalWeeks }),
      until: shortDate(until),
    });
  }

  const summary = valid
    ? t("summary", {
        room: roomName,
        date: whenText(),
        periods: range({ first: sorted[0], last: sorted.at(-1)! }),
        // Isolated so the time range reads left to right inside the Hebrew sentence; the word joiner keeps it on one line.
        times: `⁦${timesOf(sorted[0]).start}–\u2060${timesOf(sorted.at(-1)!).end}⁩`,
      })
    : null;

  const scopeOptions = (["one", "following", "series"] as const).map((value) => ({ value, label: t(`scope.${value}`) }));
  const cancelFor = (cell: Cell): CancelAction | null => {
    if (cell.state !== "booked" || cell.over || readOnly || !(cell.mine || canManage)) return null;
    const span = spans.get(cell.groupId)!;
    return {
      question: cell.mine
        ? t("cancelQuestionMine", { room: roomName, date: shortDate(date), periods: range(span) })
        : t("cancelQuestionOther", { name: cell.staffName, date: shortDate(date), periods: range(span) }),
      label: cell.mine ? t("cancelMineRange", { periods: range(span) }) : t("cancelBooking", { name: cell.staffName, periods: range(span) }),
      extra: cell.seriesId ? <ScopeChoice legend={t("cancelWhat")} value={scope} onChange={setScope} options={scopeOptions} /> : undefined,
      onAsk: () => setScope("one"),
      onConfirm: () => cancel(cell.groupId, Boolean(cell.seriesId)),
      onEdit: editing ? undefined : () => startBookingEdit(cell.groupId, cell.mine ? null : cell.staffName),
      onEditSeries: cell.seriesId && !editing ? () => void startSeriesEdit(cell.seriesId!, cell.mine ? null : cell.staffName) : undefined,
    };
  };

  return (
    <form ref={formRef} onSubmit={(event) => void book(event)} className="space-y-4">
      {bookable && maxRepeatUntil && editing?.kind !== "booking" && (
        <RecurrenceFields compact locked={editing !== null} startDate={date} maxUntil={maxRepeatUntil} value={recurrence}
          except={canceledDates} onChange={setRecurrence}
          summary={(count) => <SeriesPreviewLine preview={preview} fallbackCount={count} />} />
      )}
      {editing?.later && (
        <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-inset ring-amber-200">
          {editing.later.periods.join() !== editing.periods.join() && (
            <p>
              {t("seriesDiffers", {
                date: shortDate(editing.later.date),
                periods: range({ first: editing.later.periods[0], last: editing.later.periods.at(-1)! }),
              })}
            </p>
          )}
          {/* The note field is below, so the warning quotes what will be written on every later date. */}
          {(editing.later.note ?? "") !== (editing.note ?? "") && (
            <p>
              {note.trim()
                ? t("seriesNoteDiffers", { date: shortDate(editing.later.date), note: note.trim() })
                : t("seriesNoteCleared", { date: shortDate(editing.later.date) })}
            </p>
          )}
        </div>
      )}
      <fieldset className="space-y-1.5" disabled={busy}>
        <legend className="mb-2 text-sm font-medium text-neutral-700">{readOnly ? t("dayTitle") : t("pickPeriods")}</legend>
        {periods.map((p) => {
          const cell = cells.find((c) => c.period === p.period)!;
          // A booking of several periods is one card, at its first period.
          const span = cell.state === "booked" ? spans.get(cell.groupId)! : null;
          if (span && span.first !== p.period) return null;
          return (
            <PeriodRow key={p.period} period={p} last={span ? timesOf(span.last) : p} cell={cell} checked={sorted.includes(p.period)} onToggle={() => toggle(p.period)}
              cancel={cancelFor(cell)} readOnly={readOnly} />
          );
        })}
      </fieldset>
      {!bookable && !readOnly && <p className="text-sm text-neutral-600">{t("nothingToBook")}</p>}
      {bookable && (
        <>
          <label className="block text-sm text-neutral-700">
            {t("note")}
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
              className="mt-1 h-9 w-full rounded-lg border border-neutral-300 px-2.5 text-neutral-900" />
          </label>
        </>
      )}
      {/* Only what must stay in sight is pinned: the last message, the summary and the button. */}
      <div className={cn("sticky bottom-0 -mx-4 space-y-2 bg-white px-4", (bookable || status) && "border-t border-neutral-200 py-2.5")}>
        <p ref={statusRef} tabIndex={-1} role={status?.kind === "error" ? "alert" : "status"}
          className={cn("rounded-lg text-sm outline-none empty:hidden", status?.kind === "error" ? "bg-red-50 p-2.5 text-red-800" : "bg-emerald-50 p-2.5 text-emerald-900")}>
          {status?.text}
        </p>
        {bookable && (
          <>
            <p className="text-sm text-neutral-700 empty:hidden" aria-live="polite">
              {sorted.length === 0 ? null : (summary ?? <span className="text-red-700">{t("notConsecutive")}</span>)}
            </p>
            <div className="flex gap-2">
            {editing && (
              <button type="button" onClick={abandonEdit} className="h-10 shrink-0 rounded-lg px-3 text-sm text-neutral-700 hover:bg-neutral-100">
                {t("cancelEditSeries")}
              </button>
            )}
            <button type="submit" disabled={busy || !valid || !changed}
              className="sg-button-primary h-10 grow rounded-lg text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100">
              {busy ? t("booking") : !editing ? t("book") : editing.kind === "series" ? t("saveSeries", { date: shortDate(date) }) : t("saveBooking")}
            </button>
            </div>
          </>
        )}
      </div>
    </form>
  );
}
