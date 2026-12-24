"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, ArchiveRestore, ChevronDown, ChevronUp, Pencil, Plus } from "lucide-react";
import type { Room } from "@/lib/validations/rooms";
import { ConfirmButton } from "./ConfirmButton";
import { roomsFetch } from "./rooms-api";
import { useRoomsErrorText } from "./error-text";

const INPUT = "h-9 rounded-lg border border-neutral-300 bg-white px-2.5 text-sm";
const ICON_SIZE = "grid size-10 shrink-0 place-items-center p-0 md:size-8 pointer-coarse:size-10";
const ICON_BUTTON = `${ICON_SIZE} rounded-md text-neutral-600 hover:bg-neutral-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-30`;

type Feedback = { roomId: string | null; error: boolean; text: string } | null;

/** Add, rename, reorder, archive and restore the school's rooms. Errors show next to the room they concern. */
export function RoomsList({ rooms, archived }: { rooms: Room[]; archived: Room[] }) {
  const t = useTranslations("rooms");
  const errorText = useRoomsErrorText();
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const busy = useRef(false);
  const listRef = useRef<HTMLUListElement>(null);

  /** Runs one change; buttons stay enabled (aria-disabled guards) so keyboard focus is never dropped. */
  async function run(roomId: string | null, url: string, method: string, body: unknown, okText: string): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setFeedback(null);
    const result = await roomsFetch(url, method, body);
    busy.current = false;
    setFeedback(result.ok ? { roomId, error: false, text: okText } : { roomId, error: true, text: errorText(result.error, result.details) });
    if (result.ok) router.refresh();
    return result.ok;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (await run(null, "/api/v1/rooms", "POST", { name }, t("manage.added", { name }))) setNewName("");
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const ok = await run(editing.id, `/api/v1/rooms/${editing.id}`, "PATCH", { name: editing.name }, t("manage.renamed"));
    if (ok) closeRename();
  }

  /** The row disappears on success, so its message moves under the list. */
  async function restore({ id, name }: Room) {
    const text = t("manage.restored", { name });
    if (await run(id, `/api/v1/rooms/${id}/restore`, "POST", undefined, text)) setFeedback({ roomId: null, error: false, text });
  }

  /** Back to the room's pencil button: the form replaced it, so find it again once the row re-renders. */
  function closeRename() {
    const roomId = editing?.id;
    setEditing(null);
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLButtonElement>(`[data-rename="${roomId}"]`)?.focus(),
    );
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= rooms.length) return;
    const ids = rooms.map((r) => r.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(rooms[index].id, "/api/v1/rooms/order", "PUT", { ids }, t("manage.moved", { name: rooms[index].name }));
  }

  const rowFeedback = (roomId: string | null) =>
    feedback && feedback.roomId === roomId ? (
      <p id={roomId ? `room-feedback-${roomId}` : undefined} role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-red-700" : "text-sm text-emerald-800"}>
        {feedback.text}
      </p>
    ) : null;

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
                    aria-invalid={feedback?.roomId === room.id && feedback.error}
                    aria-describedby={feedback?.roomId === room.id ? `room-feedback-${room.id}` : undefined} onChange={(e) => setEditing({ id: room.id, name: e.target.value })} required maxLength={60} autoFocus className={`${INPUT} min-w-40 grow`} />
                  <button type="submit" className="sg-button-primary rounded-md px-3 py-1.5 text-sm">{t("manage.save")}</button>
                  <button type="button" onClick={closeRename} className="rounded-md px-2 py-1.5 text-sm hover:bg-neutral-100">{t("manage.cancel")}</button>
                </form>
              ) : (
                // The archive question wraps under the name instead of squeezing it.
                <div className="flex flex-wrap items-center gap-0.5">
                  <span className="min-w-0 grow basis-24 truncate text-sm font-medium">{room.name}</span>
                  <button type="button" aria-disabled={index === 0} aria-label={t("manage.moveUp", { name: room.name })} onClick={() => move(index, -1)} className={ICON_BUTTON}>
                    <ChevronUp aria-hidden="true" className="size-4" />
                  </button>
                  <button type="button" aria-disabled={index === rooms.length - 1} aria-label={t("manage.moveDown", { name: room.name })} onClick={() => move(index, 1)} className={ICON_BUTTON}>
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
                      if (await run(room.id, `/api/v1/rooms/${room.id}`, "DELETE", undefined, text)) setFeedback({ roomId: null, error: false, text });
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
