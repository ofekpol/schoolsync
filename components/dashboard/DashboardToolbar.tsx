"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { CalendarViewToggle } from "./CalendarViewToggle";
import { ViewSwitchStatus } from "./ViewSwitchStatus";

type DashboardView = "weekly" | "monthly";

interface Props {
  title: string;
  view: DashboardView;
  onViewChange: (next: DashboardView) => void;
  isSwitchingView: boolean;
  /** Grade focus chips (already rendered), or null when there is one grade. */
  gradeFilter: ReactNode;
  /** Export / import buttons, kept together at the row's end. */
  fileActions: ReactNode;
  onNewEvent?: () => void;
  /** Extra creation actions (e.g. the smart adder) shown beside "new event". */
  createActions?: ReactNode;
}

/**
 * Dashboard header: the title and the main action share one row, so
 * "new event" always sits in the same place; view, grade focus and
 * file actions share the row below.
 */
export function DashboardToolbar({
  title,
  view,
  onViewChange,
  isSwitchingView,
  gradeFilter,
  fileActions,
  onNewEvent,
  createActions,
}: Props) {
  const t = useTranslations("dashboard");

  return (
    <div className="space-y-4 px-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[var(--sg-ink)]">{title}</h1>
        {onNewEvent && (
          <div className="flex items-center gap-2">
            {createActions}
            <button
              type="button"
              onClick={onNewEvent}
              className="sg-button-primary sg-press inline-flex h-10 items-center gap-1.5 rounded-xl ps-3.5 pe-4 text-sm font-semibold"
            >
              <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
              {t("newEvent")}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex items-center gap-2">
          <CalendarViewToggle
            label={t("viewLabel")}
            value={view}
            onChange={onViewChange}
            options={[
              { value: "weekly", label: t("viewWeekly") },
              { value: "monthly", label: t("viewMonthly") },
            ]}
          />
          <ViewSwitchStatus pending={isSwitchingView} />
        </div>
        {gradeFilter}
        <div className="flex flex-wrap items-center gap-2 sm:ms-auto">{fileActions}</div>
      </div>
    </div>
  );
}
