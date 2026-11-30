"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";

export interface MyBookingRow {
  groupId: string;
  roomId: string;
  roomName: string;
  date: string;
  dateLabel: string;
  first: number;
  last: number;
  times: string | null;
  note: string | null;
}

/** The caller's upcoming bookings, each with its periods, times, a link to the room and a cancel. */
export function MyBookings({ bookings }: { bookings: MyBookingRow[] }) {
  const t = useTranslations("rooms");
  const router = useRouter();
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);

  async function cancel(groupId: string) {
    const result = await roomsFetch(`/api/v1/rooms/bookings/${groupId}`, "DELETE");
    setStatus(result.ok ? { error: false, text: t("canceledOk") } : { error: true, text: t(`errors.${result.error}`) });
    if (result.ok) router.refresh();
  }

  if (bookings.length === 0) return <p className="text-sm text-neutral-500">{t("noBookings")}</p>;
  return (
    <div className="space-y-2">
      <ul className="sg-card divide-y divide-neutral-200 rounded-xl">
        {bookings.map((b) => {
          const periods = t("periodRange", { first: b.first, last: b.last, count: b.last - b.first + 1 });
          return (
            <li key={b.groupId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <div className="min-w-0">
                <Link href={`/rooms/${b.roomId}?date=${b.date}` as Route} className="font-semibold hover:underline">{b.roomName}</Link>
                <span className="text-neutral-600">
                  {" · "}{b.dateLabel}{" · "}{periods}
                  {b.times && <> (<bdi dir="ltr" className="tabular-nums">{b.times}</bdi>)</>}
                </span>
                {b.note && <span className="block text-neutral-500">{b.note}</span>}
              </div>
              <ConfirmButton
                label={t("cancelBookingIn", { room: b.roomName, date: b.dateLabel, periods })}
                question={t("cancelQuestionMine", { room: b.roomName, periods })}
                confirmLabel={t("cancelYes")}
                onConfirm={() => cancel(b.groupId)}
              >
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
