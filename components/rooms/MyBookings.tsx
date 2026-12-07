"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarClock, Repeat } from "lucide-react";
import { formatCalendarDate } from "@/lib/datetime";
import { periodRangeTimes, type Week } from "@/lib/rooms/week-schema";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";
import type { MyBooking } from "./board/types";

interface Props {
  bookings: MyBooking[];
  week: Week | null;
  /** Show the booking's day with its room's panel open. */
  onOpen: (booking: MyBooking) => void;
  onChanged: (booking: MyBooking) => Promise<void>;
}

/** The caller's upcoming bookings as cards: room, day, periods and times, a way back to it, and cancel. */
export function MyBookings({ bookings, week, onOpen, onChanged }: Props) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  async function cancel(booking: MyBooking) {
    const result = await roomsFetch(`/api/v1/rooms/bookings/${booking.groupId}`, "DELETE");
    if (result.ok) await onChanged(booking);
    setStatus(result.ok ? { error: false, text: t("canceledOk") } : { error: true, text: t(`errors.${result.error}`) });
  }

  if (bookings.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-dashed border-neutral-300 px-4 py-5 text-sm text-neutral-600">
        <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-neutral-400" />
        {t("board.noBookings")}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {bookings.map((b) => {
          const first = Math.min(...b.periods);
          const last = Math.max(...b.periods);
          const periods = t("periodRange", { first, last, count: last - first + 1 });
          const dateLabel = formatCalendarDate(b.date, locale);
          const times = periodRangeTimes(week, b.date, first, last);
          return (
            <li key={b.groupId} className="sg-card flex flex-col gap-2 rounded-xl p-3 text-sm">
              <button type="button" onClick={() => onOpen(b)} className="min-w-0 rounded-md text-start hover:underline">
                <span className="block font-semibold text-neutral-900">
                  {b.seriesId && <Repeat aria-label={t("seriesTag")} className="me-1 inline size-3.5" />}
                  {b.roomName}
                </span>
                <span className="block text-neutral-700">{dateLabel}</span>
                <span className="block text-neutral-600">
                  {periods}
                  {times && <> · <bdi dir="ltr" className="tabular-nums">{times}</bdi></>}
                </span>
              </button>
              {b.note && <span className="text-neutral-600">{b.note}</span>}
              <ConfirmButton className="-ms-2 self-start"
                label={t("cancelBookingIn", { room: b.roomName, date: dateLabel, periods })}
                question={t("cancelQuestionMine", { room: b.roomName, periods })}
                confirmLabel={t("cancelYes")}
                onConfirm={() => cancel(b)}>
                {t("cancel")}
              </ConfirmButton>
            </li>
          );
        })}
      </ul>
      <p role={status?.error ? "alert" : "status"} className={status?.error ? "text-sm text-red-700" : "text-sm text-emerald-800"}>
        {status?.text}
      </p>
    </div>
  );
}
