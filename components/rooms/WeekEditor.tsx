"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, Plus } from "lucide-react";
import { groupWeek, toggleDay, ungroupWeek, type DayGroup } from "@/lib/rooms/week-groups";
import type { Week } from "@/lib/rooms/week-schema";
import { cn } from "@/lib/utils";
import { roomsFetch } from "./rooms-api";
import { ErrorNotice, type ApiFailure } from "./ErrorNotice";
import { GroupEditor, badPeriod } from "./GroupEditor";
import { LeaveGuard } from "./LeaveGuard";

/** `id` keeps a row's place on screen while its days and times change. */
type Group = DayGroup & { id: number };

const toGroups = (week: Week): Group[] => groupWeek(week).map((group, id) => ({ ...group, id }));
const same = (a: Week, b: Week) => JSON.stringify(a) === JSON.stringify(b);

interface Props {
  /** The saved week, or a suggested default. */
  initial: Week;
  /** Nothing is saved yet, so the suggestion can be saved as it is. */
  isNew?: boolean;
}

/** The school's hours: one timetable for the regular days, and a folded row for each group of days that differs. */
export function WeekEditor({ initial, isNew = false }: Props) {
  const t = useTranslations("rooms");
  const tDays = useTranslations("weekdays");
  const router = useRouter();
  const nextId = useRef(100);
  const [saved, setSaved] = useState<Week>(() => ungroupWeek(groupWeek(initial)));
  const [stored, setStored] = useState(!isNew);
  const [groups, setGroups] = useState<Group[]>(() => toGroups(initial));
  const [openId, setOpenId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  // The pressed button is gone or disabled by now, so the message takes the focus.
  useEffect(() => {
    if (status) statusRef.current?.focus();
  }, [status]);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const week = ungroupWeek(groups);
  /** A row of other hours with no day yet: it cannot be saved, and must not vanish quietly. */
  const dayless = groups.slice(1).find((g) => g.days.length === 0);
  const dirty = !same(week, saved) || dayless !== undefined;

  function change(next: Group[]) {
    setStatus(null);
    setFailure(null);
    setGroups(next);
  }
  const setPeriods = (index: number, periods: Group["periods"]) =>
    change(groups.map((g, i) => (i === index ? { ...g, periods } : g)));
  /** A row whose last day moved elsewhere has nothing left to say. */
  const setDay = (index: number, day: number) =>
    change(toggleDay(groups, index, day).filter((g, i) => i === 0 || i === index || g.days.length > 0 || groups[i].days.length === 0));

  function addException() {
    const id = nextId.current++;
    change([...groups, { id, days: [], periods: groups[0].periods }]);
    setOpenId(id);
  }
  /** The row's days go back to the regular hours. */
  const removeException = (index: number) =>
    change(
      groups
        .map((g, i) => (i === 0 ? { ...g, days: [...g.days, ...groups[index].days].sort((a, b) => a - b) } : g))
        .filter((_, i) => i !== index),
    );

  async function save(event: FormEvent) {
    event.preventDefault();
    const bad = groups.find((g) => g.days.length > 0 && g.periods.some((_, i) => badPeriod(g.periods, i)));
    if (bad) {
      setOpenId(bad.id);
      const number = bad.periods.findIndex((_, i) => badPeriod(bad.periods, i)) + 1;
      const days = bad.days.map((day) => tDays(`short_${day}` as "short_0")).join(", ");
      return setStatus({ error: true, text: t("manage.weekInvalidAt", { days, number }) });
    }
    if (dayless) {
      setOpenId(dayless.id);
      return setStatus({ error: true, text: t("manage.chooseOtherDays") });
    }
    setBusy(true);
    setStatus(null);
    setFailure(null);
    const result = await roomsFetch("/api/v1/rooms/week", "PUT", { week });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    setSaved(week);
    setStored(true);
    setGroups(toGroups(week));
    setOpenId(null);
    setStatus({ error: false, text: t("manage.saved") });
    router.refresh();
  }

  return (
    <form onSubmit={save} >
      <fieldset disabled={busy} className="space-y-6">
        <GroupEditor group={groups[0]} daysLabel={t("manage.schoolDays")} onToggleDay={(day) => setDay(0, day)}
          onPeriods={(periods) => setPeriods(0, periods)} />
        <div className="space-y-1 border-t border-neutral-200 pt-4">
          {groups.slice(1).map((group, i) => (
            <ExceptionRow key={group.id} group={group} open={openId === group.id}
              onToggleOpen={() => setOpenId(openId === group.id ? null : group.id)}
              onToggleDay={(day) => setDay(i + 1, day)} onPeriods={(periods) => setPeriods(i + 1, periods)}
              onRemove={() => removeException(i + 1)} />
          ))}
          <button type="button" onClick={addException}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-blue-700 hover:bg-blue-50">
            <Plus aria-hidden="true" className="size-4" />
            {t("manage.addException")}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || (stored && !dirty) || week.days.length === 0}
            className="sg-button-primary h-10 rounded-lg px-4 text-sm font-semibold disabled:opacity-50">
            {t("manage.saveWeek")}
          </button>
          {dirty && (
            <button type="button" onClick={() => { change(toGroups(saved)); setOpenId(null); setStatus({ error: false, text: t("manage.changesUndone") }); }}
              className="h-10 rounded-lg px-3 text-sm text-neutral-700 hover:bg-neutral-100">
              {t("manage.undoChanges")}
            </button>
          )}
          <p ref={statusRef} tabIndex={-1} id="week-status" role={status?.error ? "alert" : "status"}
            className={cn("text-sm outline-none", status?.error ? "basis-full text-red-700" : status ? "text-emerald-800" : "text-amber-800")}>
            {status?.text ?? (dirty ? t("manage.unsaved") : null)}
          </p>
        </div>
        {failure && <ErrorNotice failure={failure} />}
      </fieldset>
      {dirty && <LeaveGuard />}
    </form>
  );
}

interface ExceptionRowProps {
  group: Group;
  open: boolean;
  onToggleOpen: () => void;
  onToggleDay: (day: number) => void;
  onPeriods: (periods: Group["periods"]) => void;
  onRemove: () => void;
}

/** "ו׳ · 5 שיעורים · 08:00–11:45", opening to its days and times. */
function ExceptionRow({ group, open, onToggleOpen, onToggleDay, onPeriods, onRemove }: ExceptionRowProps) {
  const t = useTranslations("rooms");
  const tDays = useTranslations("weekdays");
  const { days, periods, id } = group;
  const names = days.map((day) => tDays(`short_${day}` as "short_0")).join(", ") || t("manage.otherDays");
  const panelId = `week-group-${id}`;
  return (
    <section aria-label={names}>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={onToggleOpen}
        className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 text-start text-sm hover:bg-neutral-50">
        <span className="min-w-0 grow">
          <span className="font-semibold text-neutral-900">{names}</span>
          <span className="text-neutral-600">
            {" · "}{t("manage.periodCount", { count: periods.length })}
            {" · "}<bdi dir="ltr" className="tabular-nums">{periods[0].start}–{periods.at(-1)!.end}</bdi>
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-neutral-500 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {open && (
        <div id={panelId} className="space-y-3 pb-4 pt-2">
          <GroupEditor group={group} daysLabel={t("manage.exceptionDays")} onToggleDay={onToggleDay} onPeriods={onPeriods} />
          <button type="button" onClick={onRemove} className="h-9 rounded-lg px-2 text-sm text-neutral-700 hover:bg-neutral-100">
            {t("manage.backToRegular")}
          </button>
        </div>
      )}
    </section>
  );
}
