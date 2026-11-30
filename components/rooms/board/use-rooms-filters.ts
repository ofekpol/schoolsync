"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseRoomsQuery, roomsQueryHref, type RoomsFilters } from "./rooms-query";

/**
 * Filters held in React state and mirrored into the URL with the History API, so a change never
 * reloads or re-renders the server page. A new date gets its own history entry (Back returns to
 * the previous day); filter tweaks replace the current one.
 */
export function useRoomsFilters(initial: RoomsFilters, defaultDate: string) {
  const [filters, setFilters] = useState(initial);
  const latest = useRef(filters);

  useEffect(() => {
    latest.current = filters;
  }, [filters]);

  useEffect(() => {
    const onPop = () => setFilters(parseRoomsQuery(new URLSearchParams(window.location.search), defaultDate));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [defaultDate]);

  const update = useCallback(
    (patch: Partial<RoomsFilters>) => {
      const prev = latest.current;
      const next = { ...prev, ...patch };
      latest.current = next;
      setFilters(next);
      const href = roomsQueryHref(next, defaultDate);
      if (next.date !== prev.date) window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    [defaultDate],
  );

  return { filters, update };
}
