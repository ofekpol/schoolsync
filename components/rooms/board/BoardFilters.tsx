"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal, X } from "lucide-react";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { DateJump } from "./DayPicker";
import { NO_FILTER, hasActiveFilter, type RoomsFilters } from "./rooms-query";

interface Props {
  filters: RoomsFilters;
  today: string;
  /** The last date that can be booked. */
  yearEnd: string | null;
  /** Every period of the shown date, so a filter can be picked even while it hides some. */
  periods: WeekPeriod[];
  onChange: (patch: Partial<RoomsFilters>) => void;
}

const VIEWS = ["all", "free", "mine"] as const;
const VIEW_KEY = { all: "board.viewAll", free: "board.viewFree", mine: "board.viewMine" } as const;

const PHONE_BUTTON = "inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors active:scale-95";
const PHONE_ON = "border-blue-600 bg-blue-600 text-white";
const PHONE_OFF = "border-neutral-300 bg-white text-neutral-800";

/**
 * Search, which rooms to show, and which periods: all apply as you go, with no reload.
 * On a phone only "free" stays out; the rest opens from one button that counts what is on.
 */
export function BoardFilters({ filters, today, yearEnd, periods, onChange }: Props) {
  const t = useTranslations("rooms");
  const [open, setOpen] = useState(false);
  const hiddenActive = [filters.periods.length > 0, filters.view === "mine", filters.q !== ""].filter(Boolean).length;
  const phoneToggle = (view: "free" | "mine") => (
    <button type="button" aria-pressed={filters.view === view}
      onClick={() => onChange({ view: filters.view === view ? "all" : view })}
      className={cn(PHONE_BUTTON, "md:hidden", filters.view === view ? PHONE_ON : PHONE_OFF)}>
      {t(VIEW_KEY[view])}
    </button>
  );
  const togglePeriod = (n: number) =>
    onChange({ periods: filters.periods.includes(n) ? filters.periods.filter((p) => p !== n) : [...filters.periods, n] });

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 max-md:gap-x-2">
      {phoneToggle("free")}
      <button type="button" aria-expanded={open} aria-controls="rooms-filters" onClick={() => setOpen(!open)}
        aria-label={hiddenActive > 0 ? t("board.filtersActive", { count: hiddenActive }) : undefined}
        className={cn(PHONE_BUTTON, "md:hidden", PHONE_OFF, open && "bg-neutral-100")}>
        <SlidersHorizontal aria-hidden="true" className="size-4" />
        {t("board.filters")}
        {hiddenActive > 0 && (
          <span className="grid size-5 place-items-center rounded-full bg-blue-600 text-xs font-semibold tabular-nums text-white">{hiddenActive}</span>
        )}
      </button>
      <div id="rooms-filters" className={cn("contents", !open && "max-md:hidden")}>
        <DateJump date={filters.date} today={today} yearEnd={yearEnd} onChange={(date) => onChange({ date })} className="basis-full md:hidden" />
        <label className="relative flex min-w-48 grow basis-48 items-center">
          <span className="sr-only">{t("search")}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 size-4 text-neutral-500" />
          <input type="search" dir="auto" value={filters.q} maxLength={60} placeholder={t("searchHint")}
            onChange={(e) => onChange({ q: e.target.value })}
            className="h-9 w-full rounded-lg border border-neutral-300 bg-white ps-8 pe-2 text-sm text-neutral-900 placeholder:text-neutral-500" />
        </label>

        {phoneToggle("mine")}
        <fieldset className="flex items-center gap-2 max-md:hidden">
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
          <fieldset className="flex min-w-0 items-center gap-2 max-md:order-1 max-md:basis-full max-md:flex-wrap">
            <legend className="float-start me-1 text-sm text-neutral-600 max-md:basis-full">{t("periodsLabel")}</legend>
            <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] max-md:w-full max-md:flex-wrap">
              {periods.map((p) => {
                const on = filters.periods.includes(p.period);
                return (
                  <button key={p.period} type="button" aria-pressed={on} onClick={() => togglePeriod(p.period)}
                    aria-label={t("period", { number: p.period })} title={`${p.start}–${p.end}`}
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-lg max-md:h-10 max-md:min-w-8 max-md:grow border text-sm font-semibold tabular-nums transition-colors active:scale-95",
                      on ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400",
                    )}>
                    {p.period}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {/* Always there, so using it neither moves the board nor drops the keyboard focus. */}
        <button type="button" aria-disabled={!hasActiveFilter(filters)} onClick={() => onChange(NO_FILTER)}
          className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-neutral-700 transition-colors hover:bg-neutral-100 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent max-md:h-10">
          <X aria-hidden="true" className="size-4" />
          {t("clear")}
        </button>
      </div>
    </div>
  );
}
