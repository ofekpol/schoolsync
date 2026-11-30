import type { Route } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { addCalendarDays, jerusalemDateString } from "@/lib/datetime";

const ARROW = "rounded-md p-2 text-neutral-700 hover:bg-neutral-100";

/**
 * Previous day · date field · next day, and a "today" shortcut. Sits inside a GET form: the field is
 * named `date`, so picking a date submits it. RTL: the previous day is on the right.
 */
export async function DayNav({ date, hrefFor }: { date: string; hrefFor: (date: string) => Route }) {
  const t = await getTranslations("rooms");
  const today = jerusalemDateString(new Date());
  return (
    <div className="flex items-end gap-1">
      <Link href={hrefFor(addCalendarDays(date, -1))} aria-label={t("prevDay")} className={ARROW}>
        <ChevronRight aria-hidden="true" className="size-4 ltr:rotate-180" />
      </Link>
      <label className="flex flex-col text-xs text-neutral-600">
        {t("date")}
        <input key={date} type="date" name="date" defaultValue={date} required
          className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm text-neutral-900" />
      </label>
      <Link href={hrefFor(addCalendarDays(date, 1))} aria-label={t("nextDay")} className={ARROW}>
        <ChevronLeft aria-hidden="true" className="size-4 ltr:rotate-180" />
      </Link>
      {date !== today && (
        <Link href={hrefFor(today)} className="rounded-md px-2 py-2 text-sm text-blue-700 hover:bg-blue-50">
          {t("today")}
        </Link>
      )}
    </div>
  );
}
