"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarX2, ChevronDown, Repeat, X, type LucideIcon } from "lucide-react";
import { formatShortCalendarDate } from "@/lib/datetime";
import { periodRangeTimes, type Week } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "./ConfirmButton";
import { useDayName } from "./day-names";
import { groupPattern, selectionState, type BookingGroup } from "./board/my-bookings-groups";
import type { MyBooking } from "./board/types";

/** A finger-sized target around a small checkbox. */
const CHECK_TARGET = "-my-2 -ms-2 grid size-10 shrink-0 cursor-pointer place-items-center";
/** On a phone a cancel is one icon, so the row stays one line; the label still says what it cancels. */
const CANCEL_BUTTON = "grid size-10 place-items-center px-0 md:block md:size-auto md:min-h-8 md:px-2 md:text-sm";
/** Facts side by side; a line breaks between them, never inside one. */
const FACTS = "flex flex-wrap gap-x-3 *:whitespace-nowrap";

function CancelFace({ text, icon: Icon = X }: { text: string; icon?: LucideIcon }) {
  return (
    <>
      <Icon aria-hidden="true" className="size-4 md:hidden" />
      <span className="max-md:hidden">{text}</span>
    </>
  );
}

/** A checkbox that can also show "some" (indeterminate). */
export function TriCheckbox({ state, label, onChange }: { state: "none" | "some" | "all"; label: string; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return (
    <input ref={ref} type="checkbox" aria-label={label} checked={state === "all"} onChange={(e) => onChange(e.target.checked)}
      className="size-4 shrink-0 cursor-pointer accent-blue-700" />
  );
}

interface Props {
  group: BookingGroup;
  week: Week | null;
  selected: ReadonlySet<string>;
  expanded: boolean;
  onToggleExpanded: () => void;
  onSelect: (groupIds: string[], on: boolean) => void;
  onOpen: (booking: MyBooking) => void;
  onCancel: (bookings: MyBooking[], scope: "one" | "series") => Promise<void>;
  /** There is nothing to select in bulk: this is the only booking. */
  only: boolean;
}

/**
 * One series (or one room's one-off bookings): a header to select, cancel or open all of it, and its dates.
 * A group with a single date is just that date's row, with the room in it.
 */
export function MyBookingGroup({ group, week, selected, expanded, onToggleExpanded, onSelect, onOpen, onCancel, only }: Props) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const dayName = useDayName(locale);
  const ids = group.bookings.map((b) => b.groupId);
  const first = group.bookings[0];
  const last = group.bookings[group.bookings.length - 1];
  const range = first.date === last.date
    ? formatShortCalendarDate(first.date, locale)
    : t("mineList.range", { from: formatShortCalendarDate(first.date, locale, false), to: formatShortCalendarDate(last.date, locale, false) });
  const pattern = groupPattern(group.bookings);
  const when = group.seriesId
    ? [
        ...pattern.days.map(dayName),
        pattern.periods && t("periodRange", { ...pattern.periods, count: pattern.periods.last - pattern.periods.first + 1 }),
      ].filter((fact) => fact !== null)
    : [];
  const listId = `my-bookings-${group.key}`;

  if (group.bookings.length === 1) {
    return (
      <BookingRow booking={first} week={week} checked={selected.has(first.groupId)} room selectable={!only}
        onCheck={(on) => onSelect(ids, on)} onOpen={() => onOpen(first)} onCancel={() => onCancel([first], "one")} />
    );
  }
  return (
    <li className="sg-card rounded-xl text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
        <label className={CHECK_TARGET}>
          <TriCheckbox state={selectionState(ids, selected)} onChange={(on) => onSelect(ids, on)}
            label={t(group.seriesId ? "mineList.selectSeries" : "mineList.selectRoom", { room: group.roomName })} />
        </label>
        <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={onToggleExpanded}
          className="flex min-w-0 grow basis-0 items-center gap-2 rounded-md text-start">
          <span className="min-w-0 grow">
            <span className="block font-semibold text-neutral-900">
              {group.seriesId && <Repeat aria-label={t("seriesTag")} className="me-1 inline size-3.5" />}
              {group.roomName}
            </span>
            {when.length > 0 && <span className={cn(FACTS, "text-neutral-800")}>{when.map((fact) => <span key={fact}>{fact}</span>)}</span>}
            <span className={cn(FACTS, "text-neutral-600")}>
              <span>{t("mineList.count", { count: group.bookings.length })}</span>
              <span>{range}</span>
            </span>
          </span>
          <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-neutral-500 transition-transform", expanded && "rotate-180")} />
          <span className="sr-only">{t(expanded ? "mineList.hideDates" : "mineList.showDates")}</span>
        </button>
        {group.seriesId && (
          <ConfirmButton label={t("mineList.cancelSeriesIn", { room: group.roomName })}
            question={t("mineList.cancelSeriesQuestion", { room: group.roomName })} confirmLabel={t("cancelYes")}
            className={CANCEL_BUTTON} onConfirm={() => onCancel(group.bookings, "series")}>
            <CancelFace text={t("mineList.cancelSeries")} icon={CalendarX2} />
          </ConfirmButton>
        )}
      </div>
      {expanded && (
        <ul id={listId} className="divide-y divide-neutral-100 border-t border-neutral-200">
          {group.bookings.map((b) => (
            <BookingRow key={b.groupId} booking={b} week={week} checked={selected.has(b.groupId)}
              onCheck={(on) => onSelect([b.groupId], on)} onOpen={() => onOpen(b)} onCancel={() => onCancel([b], "one")} />
          ))}
        </ul>
      )}
    </li>
  );
}

interface RowProps {
  booking: MyBooking;
  week: Week | null;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onOpen: () => void;
  onCancel: () => Promise<void>;
  /** Standing alone, not under a group's header: a card that names its room. */
  room?: boolean;
  selectable?: boolean;
}

/** One date of the group: select it, open it on the board, or cancel just it. */
function BookingRow({ booking: b, week, checked, onCheck, onOpen, onCancel, room = false, selectable = true }: RowProps) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const first = Math.min(...b.periods);
  const last = Math.max(...b.periods);
  const periods = t("periodRange", { first, last, count: last - first + 1 });
  const date = formatShortCalendarDate(b.date, locale);
  const times = periodRangeTimes(week, b.date, first, last);
  return (
    <li className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3", room ? "sg-card rounded-xl py-3 text-sm" : "py-2", checked && "bg-blue-50/60")}>
      {selectable && (
        <label className={CHECK_TARGET}>
          <input type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)}
            aria-label={t("mineList.selectBooking", { room: b.roomName, date, periods })}
            className="size-4 cursor-pointer accent-blue-700" />
        </label>
      )}
      <button type="button" onClick={onOpen} className="min-h-10 min-w-0 grow basis-0 rounded-md text-start hover:underline md:min-h-0">
        {room && (
          <span className="block font-semibold text-neutral-900">
            {b.seriesId && <Repeat aria-label={t("seriesTag")} className="me-1 inline size-3.5" />}
            {b.roomName}
          </span>
        )}
        <span className={cn(FACTS, "text-neutral-600")}>
          <span className="font-medium text-neutral-900">{date}</span>
          <span>{periods}</span>
          {times && <bdi dir="ltr" className="tabular-nums">{times}</bdi>}
        </span>
        {b.note && <span className="block text-neutral-600">{b.note}</span>}
      </button>
      <ConfirmButton label={t("cancelBookingIn", { room: b.roomName, date, periods })}
        question={t("cancelQuestionMine", { room: b.roomName, date, periods })} confirmLabel={t("cancelYes")} onConfirm={onCancel}
        className={CANCEL_BUTTON}>
        <CancelFace text={t("cancel")} />
      </ConfirmButton>
    </li>
  );
}
