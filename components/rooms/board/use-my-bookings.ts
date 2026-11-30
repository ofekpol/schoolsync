"use client";

import { useCallback, useState } from "react";
import { MyBookingsResponseSchema } from "@/lib/validations/rooms";
import type { MyBooking } from "./types";

/** The caller's upcoming bookings, refetched after a booking or a cancel. */
export function useMyBookings(initial: MyBooking[]): { bookings: MyBooking[]; refresh: () => Promise<void> } {
  const [bookings, setBookings] = useState(initial);
  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/rooms/bookings?mine=1", { cache: "no-store" });
      if (res.ok) setBookings(MyBookingsResponseSchema.parse(await res.json()).bookings);
    } catch {
      // The list catches up on the next refresh; the grid already shows the change.
    }
  }, []);
  return { bookings, refresh };
}
