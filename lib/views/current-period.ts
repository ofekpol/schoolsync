const TZ = "Asia/Jerusalem";

export function jerusalemDateKey(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function findCurrentMonthStart(months: { startDate: string }[], today = new Date()): string | null {
  const todayMonth = jerusalemDateKey(today).slice(0, 7);
  return months.find((month) => month.startDate.startsWith(todayMonth))?.startDate ?? null;
}
