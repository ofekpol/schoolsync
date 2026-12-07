"use client";

import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { hasActiveFilter, type RoomsFilters } from "./rooms-query";

interface Props {
  filters: RoomsFilters;
  /** Every period of the shown date, so a filter can be picked even while it hides some. */
  periods: WeekPeriod[];
  onChange: (patch: Partial<RoomsFilters>) => void;
}

const VIEWS = ["all", "free", "mine"] as const;
const VIEW_KEY = { all: "board.viewAll", free: "board.viewFree", mine: "board.viewMine" } as const;

/** Search, which rooms to show, and which periods: all apply as you go, with no reload. */
export function BoardFilters({ filters, periods, onChange }: Props) {
  const t = useTranslations("rooms");
  const togglePeriod = (n: number) =>
    onChange({ periods: filters.periods.includes(n) ? filters.periods.filter((p) => p !== n) : [...filters.periods, n] });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <label className="relative flex min-w-48 grow basis-56 items-center">
        <span className="sr-only">{t("search")}</span>
        <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 size-4 text-neutral-500" />
        <input type="search" dir="auto" value={filters.q} maxLength={60} placeholder={t("searchHint")}
          onChange={(e) => onChange({ q: e.target.value })}
          className="h-9 w-full rounded-lg border border-neutral-300 bg-white ps-8 pe-2 text-sm text-neutral-900 placeholder:text-neutral-500" />
      </label>

      <fieldset className="flex items-center gap-2">
        <legend className="sr-only">{t("board.view")}</legend>
        <div className="flex rounded-lg bg-neutral-100 p-0.5">
          {VIEWS.map((view) => (
            <label key={view}
              className="relative cursor-pointer rounded-md px-3 py-1.5 text-sm text-neutral-700 transition-colors has-[:checked]:bg-white has-[:checked]:font-semibold has-[:checked]:text-neutral-900 has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-600">
              <input type="radio" name="rooms-view" value={view} checked={filters.view === view}
                onChange={() => onChange({ view })} className="absolute inset-0 cursor-pointer appearance-none rounded-md opacity-0" />
              {t(VIEW_KEY[view])}
            </label>
          ))}
        </div>
      </fieldset>

      {periods.length > 0 && (
        <fieldset className="flex min-w-0 items-center gap-2">
          <legend className="float-start me-1 text-sm text-neutral-600">{t("periodsLabel")}</legend>
          <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
            {periods.map((p) => {
              const on = filters.periods.includes(p.period);
              return (
                <button key={p.period} type="button" aria-pressed={on} onClick={() => togglePeriod(p.period)}
                  aria-label={t("period", { number: p.period })} title={`${p.start}–${p.end}`}
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-lg border text-sm font-semibold tabular-nums transition-colors active:scale-95",
                    on ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400",
                  )}>
                  {p.period}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {hasActiveFilter(filters) && (
        <button type="button" onClick={() => onChange({ periods: [], view: "all", q: "" })}
          className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-100">
          <X aria-hidden="true" className="size-4" />
          {t("clear")}
        </button>
      )}
    </div>
  );
}
