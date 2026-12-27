"use client";

import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import type { DayView } from "@/lib/rooms/day";
import { formatCalendarDate } from "@/lib/datetime";
import type { BookingOutcome } from "../BookingNotice";
import { RoomDayBooking, type EditInfo } from "../RoomDayBooking";
import type { SheetTarget } from "./types";

interface Props {
  target: SheetTarget | null;
  /** The full (unfiltered) day the target is on, once it has loaded. */
  day: DayView | null;
  canManage: boolean;
  readOnly: boolean;
  yearEnd: string | null;
  today: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  /** A booking was saved: the board closes the panel and shows it. */
  onBooked: (outcome: BookingOutcome) => void;
  /** Where focus goes when the panel closes; null = back to what opened it. */
  returnFocus: () => HTMLElement | null;
}

/**
 * The page behind must not scroll with the wheel. Not React's `onWheel`, which cannot prevent it, and not a
 * scroll lock, which leaves the scrollbar's strip undimmed.
 */
function keepPageStill(event: WheelEvent) {
  const scroller = event.target instanceof Element ? event.target.closest("[data-sheet-scroll]") : null;
  if (!scroller || scroller.scrollHeight <= scroller.clientHeight) event.preventDefault();
}
const holdWheel = (element: HTMLElement | null) => element?.addEventListener("wheel", keepPageStill, { passive: false });

/** Spring-like ease-out for the panel; it leaves faster than it arrives. */
const POPUP =
  "fixed z-50 flex flex-col bg-white shadow-2xl outline-none transition-transform duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] " +
  "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl data-[starting-style]:translate-y-full data-[ending-style]:translate-y-full data-[ending-style]:duration-150 " +
  "md:inset-y-0 md:end-0 md:start-auto md:max-h-none md:w-[27rem] md:rounded-none md:rounded-s-2xl " +
  "md:data-[starting-style]:translate-y-0 md:data-[ending-style]:translate-y-0 " +
  "md:data-[starting-style]:translate-x-full md:data-[ending-style]:translate-x-full " +
  "md:rtl:data-[starting-style]:-translate-x-full md:rtl:data-[ending-style]:-translate-x-full " +
  "motion-reduce:transition-none";

/** One room's day in a side panel (bottom sheet on phones): book free periods, cancel bookings. */
export function BookingSheet({ target: openTarget, day, canManage, readOnly, yearEnd, today, onClose, onChanged, onBooked, returnFocus }: Props) {
  const t = useTranslations("rooms");
  const locale = useLocale();
  const [editing, setEditing] = useState<EditInfo | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Keep drawing the last room while the panel slides out after closing.
  const [target, setTarget] = useState(openTarget);
  if (openTarget && openTarget !== target) {
    setTarget(openTarget);
    setEditing(null);
  }
  // The board lets go of the day at once when the panel closes; the slide-out still shows it.
  const [lastDay, setLastDay] = useState(day);
  if (openTarget && day && day !== lastDay) setLastDay(day);
  const drawnDay = openTarget ? day : lastDay;
  const room = target && drawnDay?.date === target.date ? drawnDay.rooms.find((r) => r.id === target.roomId) : undefined;
  const dateLabel = target ? formatCalendarDate(target.date, locale, target.date.slice(0, 4) !== today.slice(0, 4)) : "";

  return (
    // "trap-focus": locking the page's scroll would leave the scrollbar's strip outside the backdrop.
    // The dialog itself would focus a button inside the element and not scroll to it.
    <Dialog.Root modal="trap-focus" open={openTarget !== null} onOpenChange={(open) => { if (!open) onClose(); }}
      onOpenChangeComplete={(open) => { if (!open) returnFocus()?.focus(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop ref={(el) => void holdWheel(el)} className="fixed inset-0 z-50 touch-none bg-neutral-950/25 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup ref={(el) => void holdWheel(el)} className={POPUP}
          // The clicked period, also when it is far down the list; the close button otherwise.
          initialFocus={() => bodyRef.current?.querySelector<HTMLElement>("input[data-period]:checked") ?? true} finalFocus={() => returnFocus() === null}>
          <header className="flex items-start justify-between gap-3 border-b border-neutral-200 px-4 pb-3 pt-4">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-lg font-bold text-neutral-900">
                {!room ? t("loading") : editing ? t(editing.kind === "series" ? "editSeriesTitle" : "editBookingTitle", { room: room.name }) : room.name}
              </Dialog.Title>
              <Dialog.Description className="text-sm text-neutral-600">{[dateLabel, editing?.owner, editing?.oneDate && t("onlyThisDate")].filter(Boolean).join(" · ")}</Dialog.Description>
            </div>
            <Dialog.Close aria-label={t("board.close")}
              className="grid size-9 shrink-0 place-items-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 active:scale-95">
              <X aria-hidden="true" className="size-5" />
            </Dialog.Close>
          </header>
          <div ref={bodyRef} data-sheet-scroll className="min-h-0 grow overflow-y-auto overscroll-contain px-4 pt-3">
            {room && drawnDay && target ? (
              drawnDay.periods.length === 0 ? (
                <p className="text-sm text-neutral-600">{t("noSchoolDay")}</p>
              ) : (
                <RoomDayBooking key={`${room.id}-${target.date}-${target.period ?? ""}`} roomId={room.id} roomName={room.name}
                  date={target.date} dateLabel={dateLabel} periods={drawnDay.periods} cells={room.cells}
                  initialPeriod={target.period} canManage={canManage} readOnly={readOnly} onChanged={onChanged} onBooked={onBooked} onEditing={setEditing}
                  maxRepeatUntil={yearEnd} />
              )
            ) : (
              <div aria-hidden="true" className="space-y-1.5">
                {[0, 1, 2, 3, 4].map((i) => <div key={i} className="sg-skel h-12 rounded-xl" />)}
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
