"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import type { z } from "zod";
import { addCalendarDays, jerusalemDateString } from "@/lib/datetime";
import { dayOfDate } from "@/lib/rooms/week-schema";
import type { SlotConflict } from "@/lib/rooms/errors";
import type { WeeklySlotSchema } from "@/lib/validations/rooms";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";
import { useRoomsErrorText, useShortDate } from "./error-text";
import { SlotConflicts } from "./SlotConflicts";

export type WeeklySlot = z.infer<typeof WeeklySlotSchema>;
export interface StaffOption {
  id: string;
  name: string;
  email: string;
}

interface Props {
  roomId: string;
  day: number;
  dayName: string;
  period: number;
  title: string;
  slot: WeeklySlot | undefined;
  staff: StaffOption[];
  onChanged: () => void;
  onClose: () => void;
}

const INPUT = "rounded-md border border-neutral-300 px-2 py-1.5 text-sm";
const QUICK_DATES = 4;

/** The next `count` dates (from today) that fall on weekday `day`. */
function nextDatesOn(day: number, count: number): string[] {
  const today = jerusalemDateString(new Date());
  const first = addCalendarDays(today, (day - dayOfDate(today) + 7) % 7);
  return Array.from({ length: count }, (_, i) => addCalendarDays(first, i * 7));
}

/** Set or clear one weekly cell of a room, and free it on single dates. */
export function SlotEditor({ roomId, day, dayName, period, title, slot, staff, onChanged, onClose }: Props) {
  const t = useTranslations("rooms");
  const errorText = useRoomsErrorText();
  const shortDate = useShortDate();
  const [label, setLabel] = useState(slot?.label ?? "");
  const [staffUserId, setStaffUserId] = useState(slot?.staffUserId ?? "");
  const [releaseDate, setReleaseDate] = useState("");
  /** Bookings a new fixed use would cover, waiting for the manager's choice. */
  const [conflicts, setConflicts] = useState<SlotConflict[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  // The button that was pressed is often gone by now, so the message takes the focus.
  useEffect(() => {
    if (status) statusRef.current?.focus();
  }, [status]);

  async function run(url: string, method: string, body: unknown, okText: string): Promise<boolean> {
    setBusy(true);
    setStatus(null);
    const result = await roomsFetch(url, method, body);
    setBusy(false);
    setConflicts(!result.ok && result.details && "conflicts" in result.details ? result.details.conflicts : null);
    if (!result.ok && result.error === "slot_has_bookings") return false;
    setStatus(result.ok ? { error: false, text: okText } : { error: true, text: errorText(result.error, result.details) });
    if (result.ok) onChanged();
    return result.ok;
  }

  /** The form empties too: a leftover label beside "save" would bring the fixed use back. */
  async function clear(slotId: string) {
    if (!(await run(`/api/v1/rooms/slots/${slotId}`, "DELETE", undefined, t("manage.cleared")))) return;
    setLabel("");
    setStaffUserId("");
  }

  function save(action?: "cancel" | "keep") {
    const bookings = action && conflicts ? { action, groupIds: conflicts.map((c) => c.groupId) } : undefined;
    const body = { day, period, label, staffUserId: staffUserId || null, bookings };
    void run(`/api/v1/rooms/${roomId}/slots`, "PUT", body, t("manage.saved"));
  }

  function release(date: string) {
    if (!slot) return;
    if (dayOfDate(date) !== day) return setStatus({ error: true, text: t("manage.wrongWeekday", { day: dayName }) });
    void run(`/api/v1/rooms/slots/${slot.id}/releases`, "POST", { date }, t("manage.releasedOk", { date: shortDate(date) }));
  }

  const upcoming = slot ? nextDatesOn(day, QUICK_DATES).filter((d) => !slot.releasedDates.includes(d)) : [];

  return (
    <section aria-label={title} className="sg-card space-y-4 rounded-xl p-4" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-balance font-semibold">{title}</h3>
        <button type="button" onClick={onClose} aria-label={t("manage.close")} className="-me-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-md text-neutral-600 hover:bg-neutral-100 pointer-coarse:size-10">
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); save(); }} className="space-y-2">
        <label className="flex flex-col gap-1 text-xs text-neutral-600">
          {t("manage.slotLabel")}
          <input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} autoFocus className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-600">
          {t("manage.slotStaff")}
          <select value={staffUserId} onChange={(e) => setStaffUserId(e.target.value)} className={INPUT}>
            <option value="">{t("manage.noStaff")}</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{staff.some((o) => o.id !== s.id && o.name === s.name) && ` · ${s.email}`}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy} className="sg-button-primary rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50">{t("manage.saveSlot")}</button>
          {slot && (
            <ConfirmButton question={t("manage.clearConfirm", { label: slot.label })} confirmLabel={t("manage.clearSlot")} disabled={busy}
              onConfirm={() => clear(slot.id)} className="text-sm">
              {t("manage.clearSlot")}
            </ConfirmButton>
          )}
        </div>
      </form>
      {conflicts && <SlotConflicts conflicts={conflicts} busy={busy} onChoose={save} />}
      {slot && (
        <div className="space-y-2 border-t border-neutral-200 pt-3">
          <h4 className="text-sm font-semibold">{t("manage.releaseTitle")}</h4>
          <div className="flex flex-wrap gap-1.5">
            {upcoming.map((date) => (
              <button key={date} type="button" disabled={busy} onClick={() => release(date)}
                className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-sm hover:border-blue-500 hover:text-blue-700">
                {shortDate(date)}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); release(releaseDate); }} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-neutral-600">
              {t("manage.otherDate")}
              <input type="date" value={releaseDate} onChange={(e) => setReleaseDate(e.target.value)} required className={INPUT} />
            </label>
            <button type="submit" disabled={busy} className="rounded-lg border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-50">{t("manage.release")}</button>
          </form>
          {slot.releasedDates.length > 0 && (
            <div className="space-y-1 text-sm">
              <p className="text-neutral-600">{t("manage.releasedOn")}</p>
              <ul className="space-y-1">
                {slot.releasedDates.map((date) => (
                  <li key={date} className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-emerald-50 ps-3 text-sm text-emerald-900">
                    {shortDate(date)}
                    <ConfirmButton label={t("manage.undoRelease", { date: shortDate(date) })} question={t("manage.undoConfirm", { date: shortDate(date) })}
                      confirmLabel={t("manage.undoYes")} disabled={busy} className="grid size-8 place-items-center p-0 pointer-coarse:size-10"
                      onConfirm={async () => { await run(`/api/v1/rooms/slots/${slot.id}/releases?date=${date}`, "DELETE", undefined, t("manage.undone")); }}>
                      <X aria-hidden="true" className="size-4" />
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <p ref={statusRef} tabIndex={-1} role={status?.error ? "alert" : "status"} className={status?.error ? "text-sm text-red-700 outline-none" : "text-sm text-emerald-800 outline-none"}>
        {status?.text}
      </p>
    </section>
  );
}
