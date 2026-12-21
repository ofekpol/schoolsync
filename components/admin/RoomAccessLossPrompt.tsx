"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { RoomAccessLoss } from "@/lib/validations/room-access";

interface Props {
  loss: RoomAccessLoss;
  busy: boolean;
  onConfirm: () => void;
  onKeep: () => void;
}

/** The one question every admin screen asks before a change that takes room permissions away from staff. */
export function RoomAccessLossPrompt({ loss, busy, onConfirm, onKeep }: Props) {
  const t = useTranslations("roomAccessLoss");
  return (
    <div role="alert" className="mt-3 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p>{t("warning", { staff: loss.staffCount, bookings: loss.bookingCount })}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onConfirm}>
          {t("confirm", { bookings: loss.bookingCount })}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onKeep}>
          {t("keep")}
        </Button>
      </div>
    </div>
  );
}
