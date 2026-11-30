import type { Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { AutoSubmitForm } from "./AutoSubmitForm";
import { DayNav } from "./DayNav";

export interface RoomsFilters {
  date: string;
  periods: number[];
  freeOnly: boolean;
  mine: boolean;
  q: string;
}

/** `/rooms` URL for these filters on another date. */
export function roomsHref(filters: RoomsFilters, date = filters.date): Route {
  const params = new URLSearchParams({ date });
  if (filters.periods.length) params.set("periods", filters.periods.join(","));
  if (filters.freeOnly) params.set("free", "1");
  if (filters.mine) params.set("mine", "1");
  if (filters.q) params.set("q", filters.q);
  return `/rooms?${params}` as Route;
}

const CHIP =
  "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-sm has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-600";

/** Filters live in the URL: checkboxes and the date apply at once; search applies on Enter. */
export async function RoomsFilterBar({ filters, dayPeriods }: { filters: RoomsFilters; dayPeriods: WeekPeriod[] }) {
  const t = await getTranslations("rooms");
  const active = filters.periods.length > 0 || filters.freeOnly || filters.mine || filters.q !== "";
  return (
    <AutoSubmitForm action="/rooms" className="sg-card space-y-3 rounded-2xl p-3 md:p-4">
      <div className="flex flex-wrap items-end gap-3">
        <DayNav date={filters.date} hrefFor={(d) => roomsHref(filters, d)} />
        <label className="flex min-w-40 grow flex-col text-xs text-neutral-600">
          {t("search")}
          <input type="search" name="q" dir="auto" defaultValue={filters.q} maxLength={60} placeholder={t("searchHint")}
            className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm text-neutral-900" />
        </label>
      </div>
      {dayPeriods.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-xs text-neutral-600">{t("periodsLabel")}</legend>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] md:flex-wrap md:overflow-visible">
            {dayPeriods.map((p) => (
              <label key={p.period} className={CHIP}>
                <input type="checkbox" name="periods" value={p.period} defaultChecked={filters.periods.includes(p.period)} className="accent-blue-600" />
                {t("period", { number: p.period })}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className={CHIP}>
          <input type="checkbox" name="free" value="1" defaultChecked={filters.freeOnly} className="accent-blue-600" />
          {t("freeOnly")}
        </label>
        <label className={CHIP}>
          <input type="checkbox" name="mine" value="1" defaultChecked={filters.mine} className="accent-blue-600" />
          {t("mineOnly")}
        </label>
        <button type="submit" className="sg-button-primary ms-auto rounded-lg px-4 py-2 text-sm font-semibold">
          {t("apply")}
        </button>
        {active && (
          <Link href={`/rooms?date=${filters.date}` as Route} className="rounded-lg px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100">
            {t("clear")}
          </Link>
        )}
      </div>
    </AutoSubmitForm>
  );
}
