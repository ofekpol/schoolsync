"use client";

import { useTranslations } from "next-intl";
import { isOpen, type Cell, type DayView } from "@/lib/rooms/day";
import { cellSpans, type CellSpan } from "@/lib/rooms/spans";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { SpanBody, SpanGlyph, spanClass, spanLabel } from "./cells";

type T = ReturnType<typeof useTranslations<"rooms">>;

export interface GridProps {
  day: DayView;
  /** The period running now when the day is today, so its column can be marked. */
  nowPeriod: number | null;
  onOpen: (roomId: string, period?: number) => void;
}

const Times = ({ p }: { p: WeekPeriod }) => (
  <bdi dir="ltr" className="tabular-nums">{p.start}–{p.end}</bdi>
);

/** A free period that is over can't be opened; everything else opens the room's panel. */
function SpanButton({ span, room, onOpen, t, className, children }: {
  span: CellSpan;
  room: { id: string; name: string };
  onOpen: GridProps["onOpen"];
  t: T;
  className?: string;
  children: React.ReactNode;
}) {
  const cell = span.cells[0];
  const label = spanLabel(span, room.name, t);
  if (cell.state === "free" && cell.over) {
    return <div role="img" aria-label={label} className={cn(spanClass(cell), className)}>{children}</div>;
  }
  return (
    <button type="button" aria-label={label} onClick={() => onOpen(room.id, isOpen(cell) ? cell.period : undefined)}
      className={cn(spanClass(cell), className)}>
      {children}
    </button>
  );
}

function RoomName({ room, onOpen, t }: { room: { id: string; name: string; cells: Cell[] }; onOpen: GridProps["onOpen"]; t: T }) {
  const open = room.cells.filter(isOpen).length;
  return (
    <button type="button" onClick={() => onOpen(room.id)} aria-label={t("board.openRoom", { room: room.name })}
      className="group/room flex w-full flex-col items-start rounded-lg px-2 py-1 text-start hover:bg-neutral-100">
      <span className="font-semibold text-neutral-900 group-hover/room:underline">{room.name}</span>
      <span className={cn("text-xs", open ? "text-emerald-700" : "text-neutral-500")}>{t("board.freeCount", { count: open })}</span>
    </button>
  );
}

/** Rooms × periods (md and up). Consecutive periods of one booking or weekly use merge into one block. */
export function DayGrid({ day, nowPeriod, onOpen }: GridProps) {
  const t = useTranslations("rooms");
  return (
    <div className="sg-card hidden overflow-x-auto rounded-2xl md:block">
      <table style={{ minWidth: `${9 + day.periods.length * 6}rem` }} className="w-full table-fixed border-separate border-spacing-1.5 p-1.5 text-sm">
        <thead>
          <tr>
            <th scope="col" className="sticky start-0 z-10 w-36 bg-[var(--sg-surface-raised)] px-2 text-start text-xs font-medium text-neutral-500">
              {t("room")}
            </th>
            {day.periods.map((p) => {
              const now = p.period === nowPeriod;
              return (
                <th key={p.period} scope="col" aria-current={now ? "time" : undefined}
                  className={cn("rounded-lg px-2 py-1.5 text-start align-bottom font-semibold", now ? "bg-blue-50 text-blue-800" : "text-neutral-800")}>
                  <span className="flex flex-wrap items-center gap-x-1.5">
                    {t("period", { number: p.period })}
                    {now && <span className="rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold leading-4 text-white">{t("board.now")}</span>}
                  </span>
                  <span className={cn("block whitespace-nowrap text-xs font-normal", now ? "text-blue-700" : "text-neutral-500")}><Times p={p} /></span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {day.rooms.map((room) => (
            <tr key={room.id}>
              <th scope="row" className="sticky start-0 z-10 bg-[var(--sg-surface-raised)] align-middle font-normal">
                <RoomName room={room} onOpen={onOpen} t={t} />
              </th>
              {cellSpans(room.cells).map((span) => (
                <td key={span.key} colSpan={span.cells.length} className="h-16 p-0 align-top">
                  <SpanButton span={span} room={room} onOpen={onOpen} t={t}>
                    <SpanBody cell={span.cells[0]} t={t} />
                  </SpanButton>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phones: one row per room, its periods as a strip of small tappable blocks; details open in the panel. */
export function DayStrips({ day, nowPeriod, onOpen }: GridProps) {
  const t = useTranslations("rooms");
  const columns = { gridTemplateColumns: `repeat(${day.periods.length}, minmax(0, 1fr))` };
  return (
    <div className="md:hidden">
      <div aria-hidden="true" style={columns}
        className="sticky top-0 z-10 mb-1 grid gap-1 bg-[var(--sg-surface-raised)] px-2 py-1 text-center leading-tight">
        {day.periods.map((p) => (
          <span key={p.period} className={cn("flex flex-col", p.period === nowPeriod ? "text-blue-800" : "text-neutral-600")}>
            <span className="text-xs font-semibold">{p.period}</span>
            <span dir="ltr" className="text-[10px] tabular-nums tracking-tight">{p.start}</span>
          </span>
        ))}
      </div>
    <ul className="space-y-2">
      {day.rooms.map((room) => (
        <li key={room.id} className="sg-card rounded-xl p-2">
          <RoomName room={room} onOpen={onOpen} t={t} />
          <div className="mt-1.5 grid gap-1" style={columns}>
            {room.cells.map((cell) => (
              <SpanButton key={cell.period} span={{ key: "", first: cell.period, last: cell.period, cells: [cell] }}
                room={room} onOpen={onOpen} t={t}
                className={cn("min-h-11 items-center gap-0 px-0 py-1 text-xs", cell.period === nowPeriod && "ring-2 ring-blue-600 ring-offset-1")}>
                <span className="font-semibold tabular-nums">{cell.period}</span>
                <SpanGlyph cell={cell} />
              </SpanButton>
            ))}
          </div>
        </li>
      ))}
    </ul>
    </div>
  );
}
