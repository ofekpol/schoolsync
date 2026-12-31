"use client";

import { useEffect, useMemo, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { CalendarEventBody, calendarEventVisual } from "@/components/CalendarEventChip";
import { formatCalendarDate, jerusalemTimeString } from "@/lib/datetime";
import type { GradeColorMap } from "@/lib/grade-colors";
import type { CalendarInputEvent } from "@/lib/views/calendar";
import { buildDayTimeline, type DayTimeline } from "@/lib/views/day-timeline";

const HOUR_PX = 56;
const MIN_COLUMN_PX = 80;

interface Props {
  /** Jerusalem calendar date, YYYY-MM-DD. */
  date: string;
  events: CalendarInputEvent[];
  gradeColors: GradeColorMap;
  selectedGrades: readonly number[];
  onEventClick: (eventId: string) => void;
  /** Omitted for people who cannot create events. */
  onNewEvent?: () => void;
  onClose: () => void;
}

/** Every event of one day on an hour axis, opened from a day in the monthly calendar. */
export function DayViewDialog({
  date,
  events,
  gradeColors,
  selectedGrades,
  onEventClick,
  onNewEvent,
  onClose,
}: Props) {
  const t = useTranslations("calendar");
  const ta = useTranslations("a11y");
  const locale = useLocale();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const timeline = useMemo(() => buildDayTimeline(date, events), [date, events]);
  const isEmpty = timeline.allDay.length === 0 && timeline.blocks.length === 0;

  useEffect(() => closeButtonRef.current?.focus(), []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const chipProps = { gradeColors, selectedGrades, onEventClick };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-view-title"
      className="sg-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 print:hidden"
      onClick={onClose}
    >
      <div
        className="sg-pop flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--sg-surface)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 border-b border-[var(--sg-hairline)] px-4 py-3">
          <h2 id="day-view-title" className="text-lg font-bold">
            {formatCalendarDate(date, locale)}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={ta("closeDialog")}
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>
        <div className="overflow-auto overscroll-contain p-4">
          {isEmpty && <p className="py-6 text-center text-sm text-neutral-600">{t("dayEmpty")}</p>}
          {timeline.allDay.length > 0 && (
            <section aria-label={t("allDay")} className="mb-4">
              <h3 className="mb-1 text-xs font-medium text-neutral-600">{t("allDay")}</h3>
              <ul className="space-y-1">
                {timeline.allDay.map((event) => (
                  <li key={event.id}>
                    <EventButton event={event} className="w-full py-1.5" {...chipProps} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {timeline.blocks.length > 0 && <HourAxis timeline={timeline} {...chipProps} />}
        </div>
        {onNewEvent && (
          <footer className="border-t border-[var(--sg-hairline)] p-3">
            <button
              type="button"
              onClick={onNewEvent}
              className="sg-press inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--sg-studio-blue)] text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("newEventThisDay")}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

type ChipProps = Pick<Props, "gradeColors" | "selectedGrades" | "onEventClick">;

function HourAxis({
  timeline: { blocks, startHour, endHour },
  ...chipProps
}: ChipProps & { timeline: DayTimeline<CalendarInputEvent> }) {
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, index) => startHour + index);
  const toPx = (minutes: number) => (minutes / 60) * HOUR_PX;
  const widest = Math.max(...blocks.map((block) => block.columns));

  return (
    <div
      className="relative my-2 ps-12"
      style={{ height: toPx((endHour - startHour) * 60), minWidth: 48 + widest * MIN_COLUMN_PX }}
    >
      {hours.map((hour, index) => (
        <div
          key={hour}
          aria-hidden="true"
          className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2 text-xs text-neutral-600 tabular-nums"
          style={{ top: index * HOUR_PX }}
        >
          <span className="w-10">{String(hour).padStart(2, "0")}:00</span>
          <span className="h-px flex-1 bg-black/[0.08]" />
        </div>
      ))}
      <ul className="relative h-full">
        {blocks.map(({ event, top, bottom, column, columns }) => (
          <li
            key={event.id}
            className="absolute p-px"
            style={{
              top: toPx(top - startHour * 60),
              height: toPx(bottom - top),
              insetInlineStart: `${(column / columns) * 100}%`,
              width: `${100 / columns}%`,
            }}
          >
            <EventButton event={event} showTime className="h-full w-full py-0.5" {...chipProps} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EventButton({
  event,
  showTime = false,
  className,
  gradeColors,
  selectedGrades,
  onEventClick,
}: ChipProps & { event: CalendarInputEvent; showTime?: boolean; className: string }) {
  const t = useTranslations("calendar");
  const visual = calendarEventVisual(event, gradeColors, selectedGrades, t("wholeSchool"));
  const badge = event.isCanceled ? t("canceled") : event.isUpdated ? t("updated") : null;
  const time = `${jerusalemTimeString(event.startAt)}–${jerusalemTimeString(event.endAt)}`;

  return (
    <button
      type="button"
      title={showTime ? `${event.title} · ${time}` : event.title}
      data-dimmed={visual.highlighted ? undefined : "true"}
      onClick={() => onEventClick(event.id)}
      className={`sg-tap flex flex-col items-stretch overflow-hidden rounded-md border border-black/5 px-1 text-start text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none ${className}`}
      style={visual.style}
    >
      {/* Side-by-side events are narrow but tall: let the title wrap, below the grade tabs if needed. */}
      <span
        className={`flex min-w-0 shrink-0 gap-1 ${
          showTime
            ? "flex-wrap items-start leading-4 [&>.truncate]:grow [&>.truncate]:basis-12 [&>.truncate]:break-words [&>.truncate]:whitespace-normal"
            : "items-center leading-5"
        }`}
      >
        <CalendarEventBody tabs={visual.tabs} title={event.title} badge={badge} />
      </span>
      {showTime && (
        <span dir="ltr" className="shrink-0 text-end text-[11px] leading-4 tabular-nums">
          {time}
        </span>
      )}
    </button>
  );
}
