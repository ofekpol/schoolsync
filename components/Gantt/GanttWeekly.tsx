"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  buildWeeklyModel,
  getWeekStart,
  type WeeklyModel,
} from "@/lib/views/gantt-weekly";
import { EventDrawer } from "./EventDrawer";
import { useRouteProgress } from "@/components/RouteProgress";
import { GanttWeeklyMobileList } from "@/components/Gantt/GanttWeeklyMobileList";
import { lanesHeight, WeeklyEventBar } from "@/components/Gantt/WeeklyEventBar";
import { utcDateString } from "@/lib/datetime";
import { DEFAULT_GRADE_COLORS, swatchFor, type GradeColorMap } from "@/lib/grade-colors";

/* ---- Layout constants ---- */
const AXIS_H = 72;
const MIN_ROW_H = 116;
const GRADE_COL_W = 88;

const rowHeight = (row: WeeklyModel["rows"][number]) => Math.max(MIN_ROW_H, lanesHeight(row.bars));

interface SerializedEvent {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  description: string | null;
  location: string | null;
  eventTypeId?: string;
  eventTypeKey: string;
  eventTypeLabelHe: string;
  eventTypeColor: string;
  eventTypeGlyph: string;
  status?: "approved" | "canceled";
  isCanceled?: boolean;
  isUpdated?: boolean;
  grades: number[];
}

interface Props {
  model: WeeklyModel;
  events: SerializedEvent[];
  gradeColors?: GradeColorMap;
  onDayClick?: (isoDate: string) => void;
  onEventClick?: (eventId: string) => void;
  onWeekChange?: (weekStart: Date) => void;
  navigationMode?: "router" | "local";
}

export function GanttWeekly({
  model,
  events,
  gradeColors = DEFAULT_GRADE_COLORS,
  onDayClick,
  onEventClick,
  onWeekChange,
  navigationMode = "router",
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const startRouteProgress = useRouteProgress();
  const modelWeekStartMs = model.weekStart.getTime();
  const [displayWeekStartMs, setDisplayWeekStartMs] = useState(modelWeekStartMs);

  // Depends on the timestamp: parents rebuild the model (and its Date) on re-render,
  // which must not undo paging unless the week itself changed.
  useEffect(() => {
    setDisplayWeekStartMs(modelWeekStartMs);
  }, [modelWeekStartMs]);

  const hydratedEvents = useMemo(
    () => events.map((e) => ({
      ...e,
      startAt: new Date(e.startAt),
      endAt: new Date(e.endAt),
      status: e.status ?? "approved",
      isCanceled: e.isCanceled ?? false,
      isUpdated: e.isUpdated ?? false,
    })),
    [events],
  );

  const eventMap = useMemo(
    () => new Map(hydratedEvents.map((e) => [e.id, e])),
    [hydratedEvents],
  );

  const displayModel = useMemo(() => {
    if (displayWeekStartMs === model.weekStart.getTime()) return model;
    return buildWeeklyModel(
      new Date(displayWeekStartMs),
      hydratedEvents,
      model.rows.map((row) => row.grade),
      new Date(),
    );
  }, [displayWeekStartMs, hydratedEvents, model]);

  const selected = selectedId ? (eventMap.get(selectedId) ?? null) : null;

  function selectEvent(eventId: string) {
    if (onEventClick) {
      onEventClick(eventId);
      return;
    }
    setSelectedId(eventId);
  }

  function setWeekStart(next: Date) {
    const iso = next.toISOString().slice(0, 10);
    const params =
      navigationMode === "local"
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams(searchParams.toString());
    params.set("week", iso);
    setDisplayWeekStartMs(next.getTime());
    onWeekChange?.(next);
    if (navigationMode === "local") {
      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
      return;
    }
    startRouteProgress();
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}` as never, { scroll: false });
    });
  }

  function navigate(delta: number) {
    setWeekStart(new Date(displayModel.weekStart.getTime() + delta * 7 * 24 * 60 * 60 * 1000));
  }

  function jumpToToday() {
    setWeekStart(getWeekStart(new Date()));
  }

  const todayIndex = displayModel.days.findIndex((d) => d.isToday);

  return (
    <div className="sg-calendar-frame" style={{ display: "flex", flexDirection: "column", fontFamily: "var(--sg-font-ui)" }}>
      {/* Week navigation */}
      <WeekNav
        model={displayModel}
        onPrev={() => navigate(-1)}
        onNext={() => navigate(1)}
        onToday={jumpToToday}
      />

      <GanttWeeklyMobileList
        model={displayModel}
        gradeColors={gradeColors}
        onDayClick={onDayClick}
        onEventClick={selectEvent}
      />

      {/* Gantt body — scrollable horizontally on narrow screens */}
      <div className="hidden overflow-x-auto px-2 pb-1 md:block sm:px-6 sm:pb-0">
      <div style={{
        marginBottom: 16,
        minWidth: 480,
        background: "var(--sg-surface)",
        border: "1px solid var(--sg-hairline)",
        borderRadius: 16,
        overflow: "hidden",
        display: "grid",
        gridTemplateColumns: `1fr ${GRADE_COL_W}px`,
        gridTemplateRows: `${AXIS_H}px 1fr`,
        position: "relative",
      }}>
        {/* Day axis */}
        <DayAxis days={displayModel.days} onDayClick={onDayClick} />

        {/* Grades column header */}
        <div style={{
          borderInlineStart: "1px solid var(--sg-hairline)",
          background: "var(--sg-surface-2)",
          display: "flex", alignItems: "flex-end",
          padding: "0 14px 12px",
        }}>
          <span style={{ fontFamily: "var(--sg-font-display)", fontSize: 12, color: "var(--sg-ink-soft)" }}>
            שכבות
          </span>
        </div>

        {/* Timeline body */}
        <div style={{ position: "relative" }}>
          {todayIndex >= 0 && <TodayLine dayIndex={todayIndex} />}
          {displayModel.rows.map((row) => (
            <GradeRow
              key={row.grade}
              row={row}
              days={displayModel.days}
              gradeColors={gradeColors}
              onSelect={selectEvent}
              onDayClick={onDayClick}
            />
          ))}
        </div>

        {/* Grade label column */}
        <div data-grade-labels style={{
          borderInlineStart: "1px solid var(--sg-hairline)",
          background: "var(--sg-surface-2)",
          display: "grid",
          gridTemplateRows: displayModel.rows.map((row) => `${rowHeight(row)}px`).join(" "),
        }}>
          {displayModel.rows.map((row) => (
            <div key={row.grade} style={{
              display: "flex", flexDirection: "column", justifyContent: "center",
              padding: "0 14px",
              borderBottom: "1px solid var(--sg-hairline-2)",
            }}>
              <GradeBadge label={row.hebrewLabel} color={gradeColors[row.grade]} />
              <div style={{ fontSize: 12, color: "var(--sg-ink-soft)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {row.bars.length} אירועים
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>{/* end overflow-x-auto scroll wrapper */}

      {!onEventClick && <EventDrawer event={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

/* ---- Day axis ---- */
function DayAxis({ days, onDayClick }: { days: WeeklyModel["days"]; onDayClick?: (isoDate: string) => void }) {
  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(7, 1fr)",
      borderBottom: "1px solid var(--sg-hairline)",
      background: "var(--sg-surface-2)",
    }}>
      {days.map((d) => (
        <button
          key={d.dayIndex}
          type="button"
          onClick={() => onDayClick?.(utcDateString(d.date))}
          disabled={!onDayClick}
          data-date-status={d.dateStatus}
          style={{
          padding: "12px 16px 12px",
          borderInlineStart: "1px solid var(--sg-hairline-2)",
          borderTop: "none", borderBottom: "none", borderInlineEnd: "none",
          background: statusBackground(d.dateStatus, d.closureColor, d.isToday),
          display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 2,
          textAlign: "start",
          cursor: onDayClick ? "pointer" : "default",
          font: "inherit",
        }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span style={{
              fontFamily: "var(--sg-font-display)", fontSize: 28, fontWeight: 700, lineHeight: 1,
              color: d.isToday ? "var(--sg-accent-ink)" : d.isWeekend ? "var(--sg-ink-mute)" : "var(--sg-ink)",
            }}>
              {d.dayOfMonth}
            </span>
            <span style={{
              fontFamily: "var(--sg-font-display)", fontSize: 15, fontWeight: 500,
              color: d.isToday ? "var(--sg-accent-ink)" : "var(--sg-ink-mute)",
            }}>
              {d.hebrewName}
            </span>
          </div>
          <div style={{ minHeight: 20, display: "flex", alignItems: "center" }}>
            {d.isToday && (
              <span style={{
                fontSize: 12, fontWeight: 600, color: "var(--sg-accent-ink)",
                background: "var(--sg-accent-soft)", borderRadius: 999, padding: "1px 8px",
              }}>
                היום
              </span>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}

/* ---- Today line ---- */
function TodayLine({ dayIndex }: { dayIndex: number }) {
  // Position at the center of the today column
  const pct = ((dayIndex + 0.5) / 7) * 100;
  return (
    <div style={{
      position: "absolute",
      insetInlineStart: `${pct}%`,
      top: 0, bottom: 0,
      borderInlineEnd: "2px solid var(--sg-accent)",
      zIndex: 5,
      pointerEvents: "none",
    }} />
  );
}

/* ---- Grade row ---- */
interface GradeRowProps {
  row: WeeklyModel["rows"][number];
  days: WeeklyModel["days"];
  gradeColors: GradeColorMap;
  onSelect: (id: string) => void;
  onDayClick?: (isoDate: string) => void;
}

function GradeRow({ row, days, gradeColors, onSelect, onDayClick }: GradeRowProps) {
  const t = useTranslations("gantt");
  return (
    <div style={{
      height: rowHeight(row), position: "relative",
      borderBottom: "1px solid var(--sg-hairline-2)",
    }}>
      {/* Day column dividers — also catches clicks on empty day area */}
      <div style={{
        position: "absolute", inset: 0,
        display: "grid", gridTemplateColumns: "repeat(7, 1fr)",
      }}>
        {days.map((d) => {
          const status = row.dayStatuses[d.dayIndex] ?? d.dateStatus;
          const color = row.closureColors[d.dayIndex] ?? d.closureColor;
          return (
          <button
            key={d.dayIndex}
            type="button"
            onClick={onDayClick ? () => onDayClick(utcDateString(d.date)) : undefined}
            disabled={!onDayClick}
            data-date-status={status}
            aria-label={
              onDayClick
                ? t("newEventOnDate", { date: utcDateString(d.date) })
                : t("cellLabel", { date: utcDateString(d.date), grade: row.grade })
            }
            style={{
              borderInlineStart: "1px solid var(--sg-hairline-2)",
              borderTop: "none", borderBottom: "none", borderInlineEnd: "none",
              background: statusBackground(status, color, false),
              cursor: onDayClick ? "pointer" : "default",
              padding: 0,
            }}
          />
          );
        })}
      </div>

      {/* Event bars */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {row.bars.map((bar) => (
          <WeeklyEventBar
            key={bar.id}
            bar={bar}
            gradeColors={gradeColors}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

function statusBackground(
  status: WeeklyModel["days"][number]["dateStatus"],
  closureColor: string | undefined,
  isToday: boolean,
): string {
  if ((status === "holiday" || status === "vacation") && closureColor) {
    return `color-mix(in oklch, ${closureColor} 16%, var(--sg-surface))`;
  }
  if (isToday) return "var(--sg-accent-soft)";
  return status === "weekend" ? "var(--sg-weekend-bg)" : "transparent";
}

/* ---- Week nav bar ---- */
interface WeekNavProps {
  model: WeeklyModel;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}

function WeekNav({ model, onPrev, onNext, onToday }: WeekNavProps) {
  const t = useTranslations("gantt");
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-3 sm:px-6">
      <div
        aria-label={t("weeklyPeriodNavigation")}
        className="col-start-2 flex items-center justify-center gap-2"
      >
        <NavBtn onClick={onPrev} aria-label={t("previousWeek")}>‹</NavBtn>
        <h1
          className="min-w-36 text-center"
          style={{
            fontFamily: "var(--sg-font-display)", fontSize: 26, fontWeight: 600,
            color: "var(--sg-ink)", margin: 0,
          }}
        >
          {t("weekLabel", { week: model.weekLabel })}
        </h1>
        <NavBtn onClick={onNext} aria-label={t("nextWeek")}>›</NavBtn>
        <TodayBtn onClick={onToday} label={t("backToToday")} />
      </div>
      <div aria-hidden="true" />
    </div>
  );
}

function TodayBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-8 items-center rounded-lg border border-[var(--sg-hairline)] bg-[var(--sg-surface)] px-3.5 text-[13px] font-medium text-[var(--sg-ink-mute)] transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      {label}
    </button>
  );
}

function NavBtn({ onClick, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        height: 32, minWidth: 36,
        borderRadius: 8, border: "1px solid var(--sg-hairline)",
        background: "var(--sg-surface)", color: "var(--sg-ink-mute)",
        fontSize: 16, cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

/* ---- Grade label: pastel pill so each grade's color is learned in both views ---- */
function GradeBadge({ label, color }: { label: string; color: string | undefined }) {
  const swatch = swatchFor(color);
  return (
    <div style={{
      alignSelf: "flex-start",
      minWidth: 40,
      padding: "4px 10px",
      borderRadius: 999,
      background: swatch.fill,
      color: swatch.ink,
      fontFamily: "var(--sg-font-display)", fontSize: 20, fontWeight: 700, lineHeight: 1.1,
      textAlign: "center",
    }}>
      {label}
    </div>
  );
}
