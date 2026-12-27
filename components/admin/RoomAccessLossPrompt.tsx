"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { RoomAccessLoss } from "@/lib/validations/room-access";

interface Props {
  loss: RoomAccessLoss;
  busy: boolean;
  /** The one staff member the change is about, when it is about one. */
  name?: string;
  /** The question this prompt replaces, when the action needs one anyway (e.g. archiving). */
  title?: string;
  /** What the confirm button says when no booking is canceled. */
  confirmLabel?: string;
  /** Gets focus when the prompt closes and focus would otherwise be lost. */
  returnTo: RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onKeep: () => void;
}

/** The one question every admin screen asks before a change that takes room permissions away from staff. */
export function RoomAccessLossPrompt({ loss, busy, name, title, confirmLabel, returnTo, onConfirm, onKeep }: Props) {
  const t = useTranslations("roomAccessLoss");
  const boxRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  // It can open below the fold of a tall dialog, while the button just pressed becomes disabled.
  useEffect(() => {
    keepRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView({ block: "nearest" });
    // On close the ref must be read late: the control to return to may be mounted again only then.
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (document.activeElement === document.body) returnTo.current?.focus();
    };
  }, [returnTo]);

  return (
    <div ref={boxRef} role="alert" className="mt-3 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      {title && <p className="font-semibold">{title}</p>}
      <p>{name ? t("warningNamed", { name, bookings: loss.bookingCount }) : t("warning", { staff: loss.staffCount, bookings: loss.bookingCount })}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onConfirm}>
          {(loss.bookingCount === 0 && confirmLabel) || t("confirm", { bookings: loss.bookingCount })}
        </Button>
        <Button ref={keepRef} type="button" size="sm" variant="ghost" disabled={busy} onClick={onKeep}>
          {t("keep")}
        </Button>
      </div>
    </div>
  );
}
