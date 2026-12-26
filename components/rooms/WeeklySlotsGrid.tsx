"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Week } from "@/lib/rooms/week-schema";
import type { Room } from "@/lib/validations/rooms";
import { cn } from "@/lib/utils";
import { roomsFetch } from "./rooms-api";
import { useDayName } from "./day-names";
import { SlotEditor, type StaffOption, type WeeklySlot } from "./SlotEditor";

interface Props {
  week: Week | null;
  rooms: Room[];
  staff: StaffOption[];
  /** Open on this cell (a link from what blocks a change). */
  initial?: { roomId: string; day: number; period: number };
}

/** Per room: days × periods of fixed weekly use. Click a cell to set, clear or free it on a date. */
export function WeeklySlotsGrid({ week, rooms, staff, initial }: Props) {
  const t = useTranslations("rooms");
  const dayName = useDayName(useLocale());
  const [roomId, setRoomId] = useState(initial?.roomId ?? rooms[0]?.id ?? "");
  // `loadedFor` keeps the grid from showing one room's slots under another room's name.
  const [slots, setSlots] = useState<{ loadedFor: string; list: WeeklySlot[] }>({ loadedFor: "", list: [] });
  const [cell, setCell] = useState<{ day: number; period: number } | null>(initial ?? null);
  // On a phone the table shows one day at a time.
  const [pickedDay, setPickedDay] = useState(initial?.day ?? week?.days[0]?.day);
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const currentRoom = useRef(roomId);
  currentRoom.current = roomId;
  const ready = slots.loadedFor === roomId;

  const load = useCallback(async () => {
    if (!roomId) return;
    setError(null);
    const result = await roomsFetch<{ slots: WeeklySlot[] }>(`/api/v1/rooms/${roomId}/slots`, "GET");
    // Another room was picked meanwhile.
    if (currentRoom.current !== roomId) return;
    if (result.ok) setSlots({ loadedFor: roomId, list: result.data.slots });
    else setError(t(`errors.${result.error}`));
  }, [roomId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (rooms.some((r) => r.id === roomId)) return;
    setRoomId(rooms[0]?.id ?? "");
    setCell(null);
  }, [rooms, roomId]);

  useEffect(() => {
    if (cell) editorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [cell]);

  if (!week) return <p className="text-sm text-neutral-500">{t("manage.needWeek")}</p>;
  if (rooms.length === 0) return <p className="text-sm text-neutral-500">{t("manage.needRoom")}</p>;

  const cellId = (day: number, period: number) => `slot-${day}-${period}`;
  function closeEditor() {
    if (cell) document.getElementById(cellId(cell.day, cell.period))?.focus();
    setCell(null);
  }
  const maxPeriods = Math.max(...week.days.map((d) => d.periods.length));
  const slotAt = (day: number, period: number) =>
    ready ? slots.list.find((s) => s.day === day && s.period === period) : undefined;
  /** Everything the cell shows, for screen readers. */
  const slotLabel = (slot: WeeklySlot, day: string) =>
    [
      t("manage.cellSlot", { day, number: slot.period, label: slot.label }),
      slot.staffName,
      slot.releasedDates.length > 0 && t("manage.releasedCount", { count: slot.releasedDates.length }),
    ].filter(Boolean).join(", ");
  const shownDay = week.days.find((d) => d.day === pickedDay) ?? week.days[0];
  const roomName = rooms.find((r) => r.id === roomId)?.name ?? "";

  return (
    <div className="space-y-3">
      <label className="flex w-fit max-w-full items-center gap-2 text-sm font-medium text-neutral-700">
        {t("manage.pickRoom")}
        <select value={roomId} onChange={(e) => { setRoomId(e.target.value); setCell(null); }} className="h-9 min-w-0 max-w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-sm font-normal text-neutral-900">
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      <div role="group" aria-label={t("manage.pickDay")} className="grid grid-cols-3 gap-1 md:hidden">
        {week.days.map((d) => (
          <button key={d.day} type="button" aria-pressed={d.day === shownDay.day}
            onClick={() => { setPickedDay(d.day); setCell(null); }}
            className={cn("h-10 grow rounded-lg border px-2.5 text-sm font-medium",
              d.day === shownDay.day ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-300 bg-white text-neutral-800")}>
            {dayName(d.day)}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 overflow-x-auto" aria-busy={!ready}>
          <table className={cn("border-separate border-spacing-1 text-sm transition-opacity max-md:w-full", !ready && "opacity-40")}>
            <caption className="sr-only">{t("manage.slotsCaption", { room: roomName })}</caption>
            <thead className="max-md:sr-only">
              <tr>
                <td />
                {week.days.map((d) => <th key={d.day} scope="col" className={cn("min-w-20 px-1 xl:min-w-24 text-start text-xs font-semibold text-neutral-600", d !== shownDay && "max-md:hidden")}>{dayName(d.day)}</th>)}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxPeriods }, (_, i) => i + 1).map((period) => (
                <tr key={period} className={cn(period > shownDay.periods.length && "max-md:hidden")}>
                  <th scope="row" className="w-px whitespace-nowrap pe-2 text-start text-xs font-medium text-neutral-600">{t("period", { number: period })}</th>
                  {week.days.map((d) => {
                    if (period > d.periods.length) return <td key={d.day} className={cn(d !== shownDay && "max-md:hidden")} />;
                    const slot = slotAt(d.day, period);
                    const name = dayName(d.day);
                    const selected = cell?.day === d.day && cell.period === period;
                    return (
                      <td key={d.day} className={cn(d !== shownDay && "max-md:hidden")}>
                        <button
                          type="button"
                          id={cellId(d.day, period)}
                          disabled={!ready}
                          aria-pressed={selected}
                          aria-label={slot ? slotLabel(slot, name) : t("manage.cellEmpty", { day: name, number: period })}
                          onClick={() => setCell({ day: d.day, period })}
                          className={cn(
                            "flex min-h-11 w-full flex-col items-start rounded-md border px-2 py-1 text-start text-xs",
                            slot ? "border-neutral-400 bg-neutral-100 font-medium hover:bg-neutral-200" : "border-dashed border-neutral-400 text-neutral-600 hover:border-blue-500 hover:text-blue-700",
                            selected && "ring-2 ring-blue-600",
                          )}
                        >
                          {slot ? slot.label : "+"}
                          {slot?.staffName && <span className="font-normal text-neutral-600">{slot.staffName}</span>}
                          {slot && slot.releasedDates.length > 0 && (
                            <span className="font-normal text-emerald-700">{t("manage.releasedCount", { count: slot.releasedDates.length })}</span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cell && ready && (
          <div ref={editorRef} className="w-full lg:sticky lg:top-4 lg:w-72 lg:shrink-0 xl:w-80">
            <SlotEditor
              key={`${roomId}-${cell.day}-${cell.period}`}
              roomId={roomId}
              day={cell.day}
              dayName={dayName(cell.day)}
              period={cell.period}
              title={t("manage.editSlotIn", { room: roomName, day: dayName(cell.day), number: cell.period })}
              slot={slotAt(cell.day, cell.period)}
              staff={staff}
              onChanged={() => void load()}
              onClose={closeEditor}
            />
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}{" "}
          <button type="button" onClick={() => void load()} className="min-h-8 font-semibold underline underline-offset-2">{t("board.retry")}</button>
        </p>
      )}
    </div>
  );
}
