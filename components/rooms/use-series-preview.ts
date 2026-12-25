"use client";

import { useEffect, useState } from "react";
import type { BookSeriesResult } from "@/lib/rooms/series";
import type { WeeklyRule } from "@/lib/recurrence";
import { roomsFetch } from "./rooms-api";

export type SeriesPreview = Pick<BookSeriesResult, "booked" | "skipped">;

interface PreviewRequest {
  roomId: string;
  date: string;
  periods: number[];
  recurrence: WeeklyRule;
  seriesId?: string;
}

/** Long enough that ticking a few boxes asks once. */
const DEBOUNCE_MS = 250;

/** Which dates a repeat would book; null while nothing is asked, or the answer is not in yet. Asks again when `day` is reloaded. */
export function useSeriesPreview(request: PreviewRequest | null, day: unknown): SeriesPreview | null {
  const key = request && JSON.stringify(request);
  const [answer, setAnswer] = useState<{ key: string; preview: SeriesPreview } | null>(null);
  useEffect(() => {
    if (!key) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await roomsFetch<SeriesPreview>("/api/v1/rooms/series/preview", "POST", JSON.parse(key));
      if (result.ok && !stale) setAnswer({ key, preview: result.data });
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, day]);
  return answer && answer.key === key ? answer.preview : null;
}
