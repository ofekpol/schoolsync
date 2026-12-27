"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarClock } from "lucide-react";
import type { Week } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { MAX_BULK_CANCEL } from "@/lib/validations/rooms";
import { ConfirmButton } from "./ConfirmButton";
import { MyBookingGroup, TriCheckbox } from "./MyBookingGroup";
import { roomsFetch } from "./rooms-api";
import { groupMyBookings, roomsOf, selectionState } from "./board/my-bookings-groups";
import type { MyBooking } from "./board/types";

interface Props {
  bookings: MyBooking[];
  week: Week | null;
  /** Show the booking's day with its room's panel open. */
  onOpen: (booking: MyBooking) => void;
  /** Bookings on these dates were canceled. */
  onChanged: (dates: string[]) => Promise<void>;
}

/** A group with this many dates or fewer starts open; longer series start folded to one line. */
const OPEN_UP_TO = 3;

type Status = { error: boolean; text: string } | null;

/** Bulk-cancels in chunks the API accepts; stops at the first failure. */
async function cancelMany(groupIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  for (let i = 0; i < groupIds.length; i += MAX_BULK_CANCEL) {
    const result = await roomsFetch("/api/v1/rooms/bookings/cancel", "POST", { groupIds: groupIds.slice(i, i + MAX_BULK_CANCEL) });
    if (!result.ok) return result;
  }
  return { ok: true };
}

/**
 * The caller's upcoming bookings, grouped by series and by room, to manage in bulk: filter to a room,
 * select dates, a group or everything shown, and cancel them in one go.
 */
export function MyBookings({ bookings, week, onOpen, onChanged }: Props) {
  const t = useTranslations("rooms");
  const [room, setRoom] = useState<string>("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Groups the user opened or folded; the rest follow `OPEN_UP_TO`. */
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [status, setStatus] = useState<Status>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  // The canceled row, with its button, is gone.
  useEffect(() => {
    if (status) statusRef.current?.focus();
  }, [status]);

  const rooms = useMemo(() => roomsOf(bookings), [bookings]);
  // A room whose last booking was canceled falls back to all rooms.
  const roomId = rooms.some((r) => r.roomId === room) ? room : "";
  const shown = useMemo(() => (roomId ? bookings.filter((b) => b.roomId === roomId) : bookings), [bookings, roomId]);
  const groups = useMemo(() => groupMyBookings(shown), [shown]);
  const shownIds = useMemo(() => shown.map((b) => b.groupId), [shown]);
  // Only what is still listed and shown counts as selected: canceled or filtered-out bookings drop out.
  const selected = useMemo(() => new Set(shownIds.filter((id) => picked.has(id))), [shownIds, picked]);

  function open(booking: MyBooking) {
    setStatus(null);
    onOpen(booking);
  }

  function select(ids: string[], on: boolean) {
    setStatus(null);
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  const isOpen = (key: string, size: number) => chosen.get(key) ?? size <= OPEN_UP_TO;
  const toggle = (key: string, size: number) => setChosen((prev) => new Map(prev).set(key, !isOpen(key, size)));

  async function cancel(items: MyBooking[], scope: "one" | "series") {
    const result = scope === "series" || items.length === 1
      ? await roomsFetch(`/api/v1/rooms/bookings/${items[0].groupId}${scope === "series" ? "?scope=series" : ""}`, "DELETE")
      : await cancelMany(items.map((b) => b.groupId));
    if (!result.ok) return setStatus({ error: true, text: t(`errors.${result.error}`) });
    select(items.map((b) => b.groupId), false);
    await onChanged([...new Set(items.map((b) => b.date))]);
    const text = scope === "series" ? t("mineList.seriesCanceledOk") : t("mineList.canceledOk", { count: items.length });
    setStatus({ error: false, text });
  }

  const statusLine = (
    <p ref={statusRef} tabIndex={-1} role={status?.error ? "alert" : "status"}
      className={cn("sticky top-2 z-10 rounded-xl px-3 py-2.5 text-sm outline-none ring-1 ring-inset empty:hidden",
        status?.error ? "bg-red-50 text-red-800 ring-red-200" : "bg-emerald-50 text-emerald-900 ring-emerald-200")}>
      {status?.text}
    </p>
  );
  if (bookings.length === 0) {
    return (
      <div className="space-y-3">
        {statusLine}
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-neutral-300 px-4 py-5 text-sm text-neutral-600">
          <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-neutral-400" />
          {t("board.noBookings")}
        </p>
      </div>
    );
  }
  const toCancel = shown.filter((b) => selected.has(b.groupId));
  return (
    <div className="space-y-3">
      {bookings.length > 1 && (
        <div className="sg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2 text-sm">
          <label className="flex items-center gap-2 font-medium text-neutral-800">
            <TriCheckbox state={selectionState(shownIds, selected)} label={t("mineList.selectAll")} onChange={(on) => select(shownIds, on)} />
            <span aria-hidden="true">{t("mineList.selectAll")}</span>
          </label>
          {rooms.length > 1 && (
            <label className="flex items-center gap-2 text-neutral-700">
              {t("room")}
              <select value={roomId} onChange={(e) => setRoom(e.target.value)}
                className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm">
                <option value="">{t("mineList.allRooms", { count: bookings.length })}</option>
                {rooms.map((r) => <option key={r.roomId} value={r.roomId}>{t("mineList.roomOption", { room: r.roomName, count: r.count })}</option>)}
              </select>
            </label>
          )}
          <span className="text-neutral-600">{t("mineList.total", { count: shown.length })}</span>
          {toCancel.length > 0 && (
            <span className="ms-auto flex flex-wrap items-center gap-2">
              <span className="font-medium text-blue-900">{t("mineList.selected", { count: toCancel.length })}</span>
              <button type="button" onClick={() => setPicked(new Set())} className="min-h-8 rounded-md px-2 text-sm text-neutral-700 hover:bg-neutral-100 pointer-coarse:min-h-10">
                {t("mineList.clearSelection")}
              </button>
              <ConfirmButton className="min-h-8 bg-red-50 text-sm pointer-coarse:min-h-10" question={t("mineList.cancelSelectedQuestion", { count: toCancel.length })}
                confirmLabel={t("cancelYes")} onConfirm={() => cancel(toCancel, "one")}>
                {t("mineList.cancelSelected", { count: toCancel.length })}
              </ConfirmButton>
            </span>
          )}
        </div>
      )}
      {statusLine}
      <ul className="space-y-2">
        {groups.map((g) => (
          <MyBookingGroup key={g.key} group={g} week={week} selected={selected} expanded={isOpen(g.key, g.bookings.length)}
            onToggleExpanded={() => toggle(g.key, g.bookings.length)} onSelect={select} onOpen={open} onCancel={cancel}
            only={bookings.length === 1} />
        ))}
      </ul>
    </div>
  );
}
