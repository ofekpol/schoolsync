import type { Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Cell, DayView } from "@/lib/rooms/day";
import type { WeekPeriod } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";

type T = Awaited<ReturnType<typeof getTranslations<"rooms">>>;

const CELL_BASE =
  "flex min-h-14 flex-col items-start gap-0.5 rounded-lg border px-2 py-1.5 text-start text-xs leading-tight";
const TAG = "rounded px-1 text-[10px] font-semibold";

/** Colour plus visible words for each state, so nothing relies on colour alone. */
function cellStyle(cell: Cell): string {
  if (cell.state === "free") {
    return cell.over
      ? "border-neutral-200 bg-neutral-50 text-neutral-500"
      : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100";
  }
  if (cell.state === "weekly") return "border-neutral-300 bg-neutral-100 text-neutral-800 hover:bg-neutral-200";
  return cell.mine
    ? "border-violet-300 bg-violet-100 text-violet-950 hover:bg-violet-200"
    : "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100";
}

function CellBody({ cell, t }: { cell: Cell; t: T }) {
  if (cell.state === "free") {
    if (cell.over) return <span>{t("over")}</span>;
    return (
      <>
        <span className="font-medium">{t("free")}</span>
        {cell.released && <span className={cn(TAG, "bg-emerald-700 text-white")}>{t("releasedTag")}</span>}
      </>
    );
  }
  if (cell.state === "weekly") {
    return (
      <>
        <span className={cn(TAG, "bg-neutral-700 text-white")}>{t("weekly")}</span>
        <span className="font-medium">{cell.label}</span>
        {cell.staffName && <span className="text-neutral-600">{cell.staffName}</span>}
      </>
    );
  }
  return (
    <>
      <span className={cn(TAG, cell.mine ? "bg-violet-700 text-white" : "bg-amber-700 text-white")}>
        {cell.mine ? t("mine") : t("booked")}
      </span>
      <span className="font-medium">{cell.staffName}</span>
      {cell.note && <span className="opacity-80">{cell.note}</span>}
    </>
  );
}

function cellLabel(cell: Cell, room: string, t: T): string {
  if (cell.state === "free") {
    if (cell.over) return t("cellOver", { room, period: cell.period });
    const label = t("bookThis", { room, period: cell.period });
    return cell.released ? `${label}, ${t("releasedTag")}` : label;
  }
  if (cell.state === "weekly") return t("cellWeekly", { room, period: cell.period, label: cell.label });
  return t("cellBooked", { room, period: cell.period, name: cell.staffName });
}

/** A cell links to the room's day (free ones with the period picked); an ended free period is plain text. */
function CellLink({ cell, room, date, t, header }: {
  cell: Cell;
  room: { id: string; name: string };
  date: string;
  t: T;
  header?: React.ReactNode;
}) {
  const body = (
    <>
      {header}
      <CellBody cell={cell} t={t} />
    </>
  );
  if (cell.state === "free" && cell.over) {
    return <div className={cn(CELL_BASE, cellStyle(cell))} aria-label={cellLabel(cell, room.name, t)}>{body}</div>;
  }
  const query = cell.state === "free" ? `?date=${date}&period=${cell.period}` : `?date=${date}`;
  return (
    <Link href={`/rooms/${room.id}${query}` as Route} aria-label={cellLabel(cell, room.name, t)} className={cn(CELL_BASE, cellStyle(cell))}>
      {body}
    </Link>
  );
}

const Times = ({ p }: { p: WeekPeriod }) => (
  <bdi dir="ltr" className="font-normal tabular-nums">{p.start}–{p.end}</bdi>
);

/** Rooms × periods for one date: a table from `md` up, one card per room below it. */
export async function RoomsDayGrid({ day }: { day: DayView }) {
  const t = await getTranslations("rooms");
  const timesOf = (period: number) => day.periods.find((p) => p.period === period)!;
  return (
    <>
      <div className="sg-card hidden overflow-x-auto rounded-2xl p-2 md:block">
        <table className="w-full border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-36 text-start font-semibold text-neutral-600">{t("room")}</th>
              {day.periods.map((p) => (
                <th key={p.period} scope="col" className="min-w-24 text-start font-semibold text-neutral-600">
                  {t("period", { number: p.period })}
                  <span className="block text-xs text-neutral-500"><Times p={p} /></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {day.rooms.map((room) => (
              <tr key={room.id}>
                <th scope="row" className="text-start font-medium">
                  <Link href={`/rooms/${room.id}?date=${day.date}` as Route} className="hover:underline">{room.name}</Link>
                </th>
                {room.cells.map((cell) => (
                  <td key={cell.period} className="align-top">
                    <CellLink cell={cell} room={room} date={day.date} t={t} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {day.rooms.map((room) => (
          <li key={room.id} className="sg-card rounded-xl p-3">
            <Link href={`/rooms/${room.id}?date=${day.date}` as Route} className="font-semibold hover:underline">{room.name}</Link>
            <ol className="mt-2 grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-3">
              {room.cells.map((cell) => (
                <li key={cell.period} className="min-w-0">
                  <CellLink
                    cell={cell}
                    room={room}
                    date={day.date}
                    t={t}
                    header={
                      <span className="flex w-full justify-between gap-1 text-xs text-current/70">
                        <span>{t("period", { number: cell.period })}</span>
                        <Times p={timesOf(cell.period)} />
                      </span>
                    }
                  />
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
    </>
  );
}
