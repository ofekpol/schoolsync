import { DayQuerySchema } from "@/lib/validations/rooms";

/** What the rooms page shows. "view" folds the old free / mine checkboxes into one choice. */
export interface RoomsFilters {
  date: string;
  periods: number[];
  view: "all" | "free" | "mine";
  q: string;
}

/** URL query → filters; anything malformed falls back to `defaultDate` with no filter. */
export function parseRoomsQuery(params: URLSearchParams | Record<string, string | undefined>, defaultDate: string): RoomsFilters {
  const flat = params instanceof URLSearchParams ? Object.fromEntries(params) : params;
  const parsed = DayQuerySchema.safeParse(flat);
  const query = parsed.success ? parsed.data : {};
  return {
    date: query.date ?? defaultDate,
    periods: query.periods ?? [],
    view: query.mine === "1" ? "mine" : query.free === "1" ? "free" : "all",
    q: query.q ?? "",
  };
}

/** Filters → `/rooms?…`; the date is left out while it is the page's default date. */
export function roomsQueryHref(filters: RoomsFilters, defaultDate: string): string {
  const params = new URLSearchParams();
  if (filters.date !== defaultDate) params.set("date", filters.date);
  if (filters.periods.length) params.set("periods", [...filters.periods].sort((a, b) => a - b).join(","));
  if (filters.view === "free") params.set("free", "1");
  if (filters.view === "mine") params.set("mine", "1");
  if (filters.q) params.set("q", filters.q);
  const query = params.toString();
  return query ? `/rooms?${query}` : "/rooms";
}

export const NO_FILTER = { periods: [], view: "all", q: "" } satisfies Partial<RoomsFilters>;

export const hasActiveFilter = (f: RoomsFilters): boolean => f.periods.length > 0 || f.view !== "all" || f.q !== "";
