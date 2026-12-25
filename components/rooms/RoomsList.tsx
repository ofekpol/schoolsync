"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, ChevronDown, ChevronUp, Pencil, Plus } from "lucide-react";
import type { Room } from "@/lib/validations/rooms";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";
import { ErrorNotice, type ApiFailure } from "./ErrorNotice";

const INPUT = "h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-sm";
const ICON_SIZE = "grid size-10 shrink-0 place-items-center p-0 md:size-8 pointer-coarse:size-10";
const ICON_BUTTON = `${ICON_SIZE} rounded-md text-neutral-600 hover:bg-neutral-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-30`;

/** `moveFocus`: the row that was acted on is gone, so the message takes the focus. */
type Feedback = { roomId: string | null; moveFocus?: boolean } & ({ text: string; error?: boolean } | { failure: ApiFailure });

const feedbackId = (roomId: string | null) => (roomId ? `room-feedback-${roomId}` : undefined);

/** Add, rename, reorder, archive and restore the school's rooms. Errors show next to the room they concern. */
export function RoomsList({ rooms: savedRooms, archived }: { rooms: Room[]; archived: Room[] }) {
  const t = useTranslations("rooms");
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const busy = useRef(false);
  // The order shows at once; quick presses are gathered and the last order is what gets saved.
  const [rooms, setRooms] = useState(savedRooms);
  const ordering = useRef(false);
  const unsavedOrder = useRef<string[] | null>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!ordering.current) setRooms(savedRooms);
  }, [savedRooms]);
  useEffect(() => {
    if (feedback?.moveFocus) feedbackRef.current?.focus();
  }, [feedback]);
  const listRef = useRef<HTMLUListElement>(null);

  /** Runs one change; buttons stay enabled (aria-disabled guards) so keyboard focus is never dropped. */
  async function run(roomId: string | null, url: string, method: string, body: unknown, okText: string): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setFeedback(null);
    const result = await roomsFetch(url, method, body);
    busy.current = false;
    setFeedback(result.ok ? { roomId, text: okText } : { roomId, failure: result });
    if (result.ok) router.refresh();
    return result.ok;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return setFeedback({ roomId: null, error: true, text: t("manage.nameRequired") });
    if (await run(null, "/api/v1/rooms", "POST", { name }, t("manage.added", { name }))) setNewName("");
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (!editing.name.trim()) return setFeedback({ roomId: editing.id, error: true, text: t("manage.nameRequired") });
    const ok = await run(editing.id, `/api/v1/rooms/${editing.id}`, "PATCH", { name: editing.name }, t("manage.renamed"));
    if (ok) closeRename();
  }

  /** The row disappears on success, so its message moves under the list. */
  async function restore({ id, name }: Room) {
    const text = t("manage.restored", { name });
    if (await run(id, `/api/v1/rooms/${id}/restore`, "POST", undefined, text)) setFeedback({ roomId: null, moveFocus: true, text });
  }

  /** Back to the room's pencil button: the form replaced it, so find it again once the row re-renders. */
  function closeRename() {
    const roomId = editing?.id;
    setEditing(null);
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLButtonElement>(`[data-rename="${roomId}"]`)?.focus(),
    );
  }

  async function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= rooms.length) return;
    const room = rooms[index];
    const next = rooms.with(index, rooms[target]).with(target, room);
    setRooms(next);
    setFeedback(null);
    unsavedOrder.current = next.map((r) => r.id);
    if (ordering.current) return;
    ordering.current = true;
    let failure: ApiFailure | null = null;
    while (unsavedOrder.current && !failure) {
      const ids: string[] = unsavedOrder.current;
      unsavedOrder.current = null;
      const result = await roomsFetch("/api/v1/rooms/order", "PUT", { ids });
      if (!result.ok) failure = result;
    }
    unsavedOrder.current = null;
    ordering.current = false;
    if (failure) setRooms(savedRooms);
    setFeedback(failure ? { roomId: room.id, failure } : { roomId: room.id, text: t("manage.moved", { name: room.name }) });
    router.refresh();
  }

  const rowFeedback = (roomId: string | null) =>
    feedback?.roomId !== roomId ? null : "failure" in feedback ? (
      <ErrorNotice id={feedbackId(roomId)} failure={feedback.failure} roomId={roomId ?? undefined} />
    ) : (
      <p ref={feedbackRef} tabIndex={-1} id={feedbackId(roomId)} role={feedback.error ? "alert" : "status"}
        className={feedback.error ? "text-sm text-red-700" : "text-sm text-emerald-800 outline-none"}>
        {feedback.text}
      </p>
    );

  return (
    <div className="space-y-3">
      {rooms.length === 0 ? (
        <p className="text-sm text-neutral-500">{t("manage.noRooms")}</p>
      ) : (
        <ul ref={listRef} aria-label={t("manage.roomsTitle")} className="divide-y divide-neutral-200">
          {rooms.map((room, index) => (
            <li key={room.id} className="space-y-1 py-1.5">
              {editing?.id === room.id ? (
                <form onSubmit={rename} className="flex flex-wrap items-center gap-2" onKeyDown={(e) => { if (e.key === "Escape") closeRename(); }}>
                  <input aria-label={t("manage.renameRoom", { name: room.name })} value={editing.name}
                    aria-invalid={feedback?.roomId === room.id}
                    aria-describedby={feedback?.roomId === room.id ? feedbackId(room.id) : undefined} onChange={(e) => setEditing({ id: room.id, name: e.target.value })} required maxLength={60} autoFocus className={`${INPUT} min-w-40 grow`} />
                  <button type="submit" className="sg-button-primary rounded-md px-3 py-1.5 text-sm">{t("manage.save")}</button>
                  <button type="button" onClick={closeRename} className="rounded-md px-2 py-1.5 text-sm hover:bg-neutral-100">{t("manage.cancel")}</button>
                </form>
              ) : (
                // The archive question wraps under the name instead of squeezing it.
                <div className="flex flex-wrap items-center gap-0.5">
                  <span className="min-w-0 grow basis-24 truncate text-sm font-medium">{room.name}</span>
                  <button type="button" aria-disabled={index === 0} aria-label={t("manage.moveUp", { name: room.name })} onClick={() => void move(index, -1)} className={ICON_BUTTON}>
                    <ChevronUp aria-hidden="true" className="size-4" />
                  </button>
                  <button type="button" aria-disabled={index === rooms.length - 1} aria-label={t("manage.moveDown", { name: room.name })} onClick={() => void move(index, 1)} className={ICON_BUTTON}>
                    <ChevronDown aria-hidden="true" className="size-4" />
                  </button>
                  <button type="button" data-rename={room.id} aria-label={t("manage.renameRoom", { name: room.name })} className={ICON_BUTTON}
                    onClick={() => { setFeedback(null); setEditing({ id: room.id, name: room.name }); }}>
                    <Pencil aria-hidden="true" className="size-4" />
                  </button>
                  <ConfirmButton
                    label={t("manage.archiveRoom", { name: room.name })}
                    question={t("manage.archiveConfirm", { name: room.name })}
                    confirmLabel={t("manage.archive")}
                    onConfirm={async () => {
                      const text = t("manage.archived", { name: room.name });
                      // The row disappears on success, so its message moves under the list.
                      if (await run(room.id, `/api/v1/rooms/${room.id}`, "DELETE", undefined, text)) setFeedback({ roomId: null, moveFocus: true, text });
                    }}
                    className={`${ICON_SIZE} text-neutral-600 hover:text-red-700 focus-visible:text-red-700`}
                  >
                    <Archive aria-hidden="true" className="size-4" />
                  </ConfirmButton>
                </div>
              )}
              {rowFeedback(room.id)}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex items-center gap-2">
        <label className="min-w-0 grow">
          <span className="sr-only">{t("manage.roomName")}</span>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} required maxLength={60} placeholder={t("manage.roomName")} className={`${INPUT} w-full`} />
        </label>
        <button type="submit" className="sg-button-primary flex h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-sm font-semibold">
          <Plus aria-hidden="true" className="size-4" />
          {t("manage.addRoom")}
        </button>
      </form>
      {rowFeedback(null)}
      {archived.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer rounded-md py-1 text-sm text-neutral-600 hover:text-neutral-900">
            {t("manage.archiveTitle", { count: archived.length })}
          </summary>
          <ul aria-label={t("manage.archiveTitle", { count: archived.length })} className="mt-1 divide-y divide-neutral-200">
            {archived.map((room) => (
              <li key={room.id} className="py-1">
                <div className="flex min-h-9 items-center gap-2">
                  <span className="min-w-0 grow truncate text-sm text-neutral-700">{room.name}</span>
                  <button type="button" aria-label={t("manage.restoreRoom", { name: room.name })} onClick={() => void restore(room)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-100">
                    <ArchiveRestore aria-hidden="true" className="size-4" />
                    {t("manage.restore")}
                  </button>
                </div>
                {rowFeedback(room.id)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
