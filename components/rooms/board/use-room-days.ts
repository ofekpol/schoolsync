"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DayView } from "@/lib/rooms/day";
import { DayViewSchema } from "@/lib/validations/rooms";

/** A cached day older than this is shown at once but fetched again in the background. */
const FRESH_MS = 30_000;

interface Entry {
  day: DayView;
  at: number;
}

async function fetchDay(date: string): Promise<DayView> {
  const res = await fetch(`/api/v1/rooms?date=${date}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`rooms day ${res.status}`);
  return DayViewSchema.parse(await res.json());
}

export interface RoomDays {
  /** The day to draw: `date`'s if loaded, else the last day shown (dimmed while `loading`). */
  day: DayView;
  loading: boolean;
  failed: boolean;
  /** Fetch `date` again and drop every other cached day (a weekly booking or cancel changes those too). */
  reload: (date?: string) => Promise<void>;
  /** Drop cached dates (e.g. after cancelling bookings on them), so the next visit fetches them. */
  forget: (dates: string[]) => void;
  /** Warm the cache for dates the user is likely to open next. */
  prefetch: (dates: string[]) => void;
}

/**
 * Unfiltered days by date, fetched once and kept: changing a filter never touches the network,
 * moving to a cached day is instant, and a tab brought back to the front refreshes what it shows.
 */
export function useRoomDays(initial: DayView, date: string): RoomDays {
  const cache = useRef(new Map<string, Entry>([[initial.date, { day: initial, at: Date.now() }]]));
  const inflight = useRef(new Map<string, Promise<DayView>>());
  const [shown, setShown] = useState<DayView>(initial);
  const [loading, setLoading] = useState(false);
  /** The date that could not be loaded. */
  const [failed, setFailed] = useState<string | null>(null);
  const wanted = useRef(date);
  wanted.current = date;

  const load = useCallback(async (target: string, force = false): Promise<DayView> => {
    const pending = inflight.current.get(target);
    if (pending && !force) return pending;
    const request = fetchDay(target);
    inflight.current.set(target, request);
    try {
      const day = await request;
      // Superseded by a newer request, or dropped by a booking since: too old to keep.
      if (inflight.current.get(target) === request) cache.current.set(target, { day, at: Date.now() });
      return day;
    } finally {
      if (inflight.current.get(target) === request) inflight.current.delete(target);
    }
  }, []);

  const show = useCallback(
    async (target: string, force: boolean, /** A drawn day is known to be wrong, so failing to replace it matters. */ required = false) => {
      const hit = cache.current.get(target);
      const current = wanted.current === target;
      if (hit && current) {
        setShown(hit.day);
      }
      if (current) setFailed(null);
      if (hit && !force && Date.now() - hit.at < FRESH_MS) return setLoading(false);
      if (current) setLoading(!hit);
      try {
        await load(target, force);
        // The cache, not the response: a slower, older response must not replace a newer one.
        const latest = cache.current.get(target);
        if (wanted.current === target && latest) {
          setShown(latest.day);
        }
      } catch {
        // A refresh in the background that fails leaves the day as it was.
        if (wanted.current === target && (!hit || required)) setFailed(target);
      } finally {
        if (wanted.current === target) setLoading(false);
      }
    },
    [load],
  );

  useEffect(() => {
    void show(date, false);
  }, [date, show]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void show(wanted.current, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [show]);

  const reload = useCallback(
    (target = wanted.current) => {
      for (const d of [...cache.current.keys()]) if (d !== target) cache.current.delete(d);
      inflight.current.clear();
      return show(target, true, true);
    },
    [show],
  );
  const prefetch = useCallback(
    (dates: string[]) => {
      for (const d of dates) if (!cache.current.has(d)) load(d).catch(() => cache.current.delete(d));
    },
    [load],
  );

  const forget = useCallback((dates: string[]) => {
    for (const d of dates) {
      cache.current.delete(d);
      inflight.current.delete(d);
    }
  }, []);

  return { day: shown, loading: loading || shown.date !== date, failed: failed === date, reload, prefetch, forget };
}
