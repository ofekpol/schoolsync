"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ChevronDown, ChevronUp, LockKeyhole, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RoomAccessLossPrompt } from "@/components/admin/RoomAccessLossPrompt";
import type { ArchivedCategory, CategoryInput, ProfileCategory } from "@/lib/validations/profile";
import type { RoomAccessLoss, SaveMode } from "@/lib/validations/room-access";
import * as api from "./categories-api";
import type { ApiFailure, CategoryErrorKey } from "./categories-api";
import { ArchivedCategories } from "./ArchivedCategories";
import { CategoryEditor } from "./CategoryEditor";

interface Props {
  initial: ProfileCategory[];
  archived: ArchivedCategory[];
  /** Demo schools can look but not change anything. */
  readOnly: boolean;
  /** categoryId -> how many staff hold one of its options (for the "admin only" warning). */
  holders?: Record<string, number>;
}

type Editing = { kind: "new" } | { kind: "row"; id: string } | null;

const NEW_CATEGORY: CategoryInput = { name: "", multiSelect: true, required: false, options: [] };

function moved(rows: ProfileCategory[], index: number, direction: -1 | 1): ProfileCategory[] {
  const next = rows.slice();
  [next[index], next[index + direction]] = [next[index + direction], next[index]];
  return next;
}

/** The school's profile categories in display order, with inline add/edit/archive/reorder. */
export function CategoryManager({ initial, archived, readOnly, holders = {} }: Props) {
  const t = useTranslations("admin.categories");
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<{ id: string; key: CategoryErrorKey } | null>(null);

  /** The form or row that was acted on is gone, so the message about it takes the focus. */
  const [done, setDone] = useState<{ text: string } | null>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => setRows(initial), [initial]);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  /** The button that opens the form again, once a canceled form has closed. */
  const reopenId = useRef<string | null>(null);
  useEffect(() => {
    if (!editing && reopenId.current) document.getElementById(reopenId.current)?.focus();
    reopenId.current = null;
  }, [editing]);

  function openEditor(next: Editing) {
    setDone(null);
    setEditing(next);
  }
  function cancelEdit(buttonId: string) {
    reopenId.current = buttonId;
    setEditing(null);
  }

  async function saveNew(input: CategoryInput) {
    const res = await api.createCategory(input);
    if (!res.ok) return res;
    setRows((r) => [...r, res.data]);
    setEditing(null);
    setDone({ text: t("saved", { name: res.data.name }) });
    router.refresh();
    return null;
  }

  async function saveEdit(id: string, input: CategoryInput, mode: SaveMode) {
    const res = await api.replaceCategory(id, input, mode);
    if (!res.ok) return res;
    if (mode === "preview") return null;
    setRows((r) => r.map((row) => (row.id === id ? res.data : row)));
    setEditing(null);
    setDone({ text: t("saved", { name: res.data.name }) });
    router.refresh();
    return null;
  }

  async function archive({ id, name }: ProfileCategory, mode: SaveMode): Promise<ApiFailure | null> {
    setRowError(null);
    setDone(null);
    const res = await api.archiveCategory(id, mode);
    if (!res.ok) {
      if (!res.loss) setRowError({ id, key: res.error });
      return res;
    }
    if (mode === "preview") return null;
    setRows((r) => r.filter((row) => row.id !== id));
    setDone({ text: t("archived", { name }) });
    router.refresh();
    return null;
  }

  async function restore(id: string): Promise<CategoryErrorKey | null> {
    const res = await api.restoreCategory(id);
    if (!res.ok) return res.error;
    setRows((r) => [...r, res.data]);
    setDone({ text: t("restored", { name: res.data.name }) });
    router.refresh();
    return null;
  }

  async function move(index: number, direction: -1 | 1) {
    if (busy || !rows[index + direction]) return;
    const previous = rows;
    const next = moved(rows, index, direction);
    setRows(next);
    setRowError(null);
    setBusy(true);
    const res = await api.reorderCategories(next.map((r) => r.id));
    setBusy(false);
    if (!res.ok) {
      setRows(previous);
      setRowError({ id: rows[index].id, key: res.error });
      return;
    }
    router.refresh();
  }

  return (
    <>
    <ul aria-label={t("listLabel")} className="divide-y divide-neutral-100 overflow-hidden rounded-lg border border-neutral-200 bg-white">
      {rows.length === 0 && editing?.kind !== "new" && (
        <li className="px-3 py-4 text-center text-sm text-neutral-500">{t("empty")}</li>
      )}
      {rows.map((row, index) => (
        <li key={row.id}>
          {editing?.kind === "row" && editing.id === row.id ? (
            <CategoryEditor initial={row} isNew={false} holderCount={holders[row.id] ?? 0}
              onSave={(input, mode) => saveEdit(row.id, input, mode)} onCancel={() => cancelEdit(`edit-category-${row.id}`)} />
          ) : (
            <CategoryRow row={row} readOnly={readOnly} isFirst={index === 0}
              isLast={index === rows.length - 1} disabled={busy}
              error={rowError?.id === row.id ? rowError.key : null}
              onEdit={() => openEditor({ kind: "row", id: row.id })}
              onMove={(direction) => move(index, direction)} onArchive={(mode) => archive(row, mode)} />
          )}
        </li>
      ))}
      {!readOnly && (
        <li>
          {editing?.kind === "new" ? (
            <CategoryEditor initial={NEW_CATEGORY} isNew onSave={saveNew} onCancel={() => cancelEdit("create-category")} />
          ) : (
            <button id="create-category" type="button" onClick={() => openEditor({ kind: "new" })}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <Plus aria-hidden="true" className="size-4" />
              {t("create")}
            </button>
          )}
        </li>
      )}
    </ul>
    {done && <p ref={doneRef} tabIndex={-1} role="status" className="mt-2 text-sm text-emerald-800 outline-none">{done.text}</p>}
    <ArchivedCategories archived={archived.filter((a) => !rows.some((row) => row.id === a.id))}
      readOnly={readOnly} onRestore={restore} />
    </>
  );
}

interface RowProps {
  row: ProfileCategory;
  readOnly: boolean;
  isFirst: boolean;
  isLast: boolean;
  disabled: boolean;
  error: CategoryErrorKey | null;
  onEdit: () => void;
  onMove: (direction: -1 | 1) => void;
  onArchive: (mode: SaveMode) => Promise<ApiFailure | null>;
}

/** One category: name, flags and options; archiving asks for confirmation in place. */
function CategoryRow(props: RowProps) {
  const { row, readOnly, error } = props;
  const t = useTranslations("admin.categories");
  const [confirming, setConfirming] = useState(false);
  const [loss, setLoss] = useState<RoomAccessLoss | null>(null);
  const [archiving, setArchiving] = useState(false);

  const archiveRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // The question replaces the button that opened it, and the other way round.
  useEffect(() => {
    if (!confirming) return;
    cancelRef.current?.focus();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mounted again only once the question is gone
      if (document.activeElement === document.body) archiveRef.current?.focus();
    };
  }, [confirming]);

  async function archive(mode: SaveMode) {
    setArchiving(true);
    const failure = await props.onArchive(mode);
    setLoss(failure?.loss ?? null);
    setArchiving(false);
    // Nobody loses room permissions: the plain question is enough.
    setConfirming(mode === "preview" && failure === null);
  }

  return (
    <div className="group px-3 py-2">
      <div className={cn("flex min-h-9 items-center gap-2.5", confirming && "max-sm:flex-wrap")}>
        {!readOnly && <MoveButtons {...props} />}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
            {row.name}
            <span className="text-xs font-normal text-neutral-500">
              {row.multiSelect ? t("multiSelect") : t("singleSelect")}
              {row.required && ` · ${t("required")}`}
            </span>
            {row.adminAssigned && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-700">
                <LockKeyhole aria-hidden="true" className="size-3" />
                {t("adminAssignedBadge")}
              </span>
            )}
          </p>
          <OptionSummary options={row.options} />
        </div>
        {!readOnly && !loss && (confirming ? (
          <span className="flex flex-wrap items-center gap-1 text-xs max-sm:basis-full">
            {t("confirmArchive", { name: row.name })}
            <Button size="xs" variant="destructive" className="pointer-coarse:h-10" disabled={archiving} onClick={() => archive("save")}>
              {t("archive")}
            </Button>
            <Button ref={cancelRef} size="xs" variant="ghost" className="pointer-coarse:h-10" onClick={() => setConfirming(false)}>{t("cancel")}</Button>
          </span>
        ) : (
          <span className="flex gap-0.5 text-neutral-600">
            <Button id={`edit-category-${row.id}`} size="icon-sm" variant="ghost" aria-label={t("editNamed", { name: row.name })}
              title={t("edit")} className="pointer-coarse:size-10" onClick={props.onEdit} disabled={props.disabled}>
              <Pencil />
            </Button>
            <Button size="icon-sm" variant="ghost" aria-label={t("archiveNamed", { name: row.name })}
              title={t("archive")} ref={archiveRef} onClick={() => archive("preview")} disabled={props.disabled || archiving}
              className="hover:bg-destructive/10 hover:text-destructive pointer-coarse:size-10">
              <Archive />
            </Button>
          </span>
        ))}
      </div>
      {loss && (
        <RoomAccessLossPrompt loss={loss} busy={archiving} returnTo={archiveRef}
          title={t("confirmArchive", { name: row.name })} confirmLabel={t("archive")} onConfirm={() => archive("confirmed")} onKeep={() => setLoss(null)} />
      )}
      {error && <p role="alert" className="pb-1 ps-9 text-xs text-destructive">{t(error)}</p>}
    </div>
  );
}

/** The options in one line; one that grants a permission carries it as a chip. */
function OptionSummary({ options }: { options: ProfileCategory["options"] }) {
  const t = useTranslations("admin.categories");
  if (!options.some((o) => o.permissions.length > 0)) {
    return <p className="truncate text-xs text-neutral-600">{options.map((o) => o.label).join(" · ") || t("noOptions")}</p>;
  }
  return (
    <ul className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-700">
      {options.map((o) => (
        <li key={o.id} className="flex items-center gap-1">
          {o.label}
          {o.permissions.length > 0 && (
            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-800">
              {t(o.permissions.includes("rooms.manage") ? "permissions.rooms.manage" : "permissions.rooms.book")}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** At the end of the list a button stays focusable (aria-disabled), so moving a row there keeps the focus. */
function MoveButtons({ row, isFirst, isLast, disabled, onMove }: RowProps) {
  const t = useTranslations("admin.categories");
  return (
    <span className="flex flex-col">
      <button type="button" aria-disabled={disabled || isFirst} onClick={() => onMove(-1)}
        aria-label={t("moveUp", { name: row.name })}
        className="grid place-items-center rounded text-neutral-600 hover:text-neutral-900 pointer-coarse:h-8 pointer-coarse:w-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-30">
        <ChevronUp aria-hidden="true" className="size-4" />
      </button>
      <button type="button" aria-disabled={disabled || isLast} onClick={() => onMove(1)}
        aria-label={t("moveDown", { name: row.name })}
        className="grid place-items-center rounded text-neutral-600 hover:text-neutral-900 pointer-coarse:h-8 pointer-coarse:w-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-30">
        <ChevronDown aria-hidden="true" className="size-4" />
      </button>
    </span>
  );
}
