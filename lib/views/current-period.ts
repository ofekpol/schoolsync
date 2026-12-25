import { jerusalemDateString } from "@/lib/datetime";

export function findCurrentMonthStart(months: { startDate: string }[], today = new Date()): string | null {
  const todayMonth = jerusalemDateString(today).slice(0, 7);
  return months.find((month) => month.startDate.startsWith(todayMonth))?.startDate ?? null;
}
