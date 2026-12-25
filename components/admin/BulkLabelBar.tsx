"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RoomAccessLossPrompt } from "@/components/admin/RoomAccessLossPrompt";
import { StaffDialog, fieldClass } from "@/components/admin/staff-ui";
import type { ProfileCategory } from "@/lib/validations/profile";
import { parseRoomAccessLoss, withConfirmation, type RoomAccessLoss } from "@/lib/validations/room-access";

export interface SelectedPerson {
  id: string;
  name: string;
  /** Selected, but the current search or filter leaves them out of the list. */
  hidden: boolean;
}

interface Props {
  people: SelectedPerson[];
  /** Admin-assigned categories that have options. */
  categories: ProfileCategory[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onAssigned: () => void;
}

type SaveResult = "saved" | "errorChanged" | "error" | RoomAccessLoss;

async function assign(optionId: string, staffIds: string[], confirmed: boolean): Promise<SaveResult> {
  const res = await fetch(withConfirmation("/api/v1/admin/staff/labels", confirmed), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ optionId, staffIds }),
  }).catch(() => null);
  if (res?.ok) return "saved";
  const body = (await res?.json().catch(() => null)) as { error?: string } | null;
  const changed = body?.error === "unknown_staff" || body?.error === "unknown_option";
  return parseRoomAccessLoss(body) ?? (changed ? "errorChanged" : "error");
}

/** Pinned under the staff list while people are selected: pick one label and add it to all of them. */
export function BulkLabelBar({ people, categories, onRemove, onClear, onAssigned }: Props) {
  const t = useTranslations("admin.staff");
  const [optionId, setOptionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"errorChanged" | "error" | null>(null);
  const [loss, setLoss] = useState<RoomAccessLoss | null>(null);
  const [doneCount, setDoneCount] = useState<number | null>(null);
  const assignRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);
  // The button that was pressed is gone, so the message takes its focus.
  useEffect(() => doneRef.current?.focus(), [doneCount]);

  async function submit(confirmed: boolean) {
    setBusy(true);
    setError(null);
    setDoneCount(null);
    const result = await assign(optionId, people.map((person) => person.id), confirmed);
    setBusy(false);
    setLoss(typeof result === "object" ? result : null);
    if (result === "errorChanged" || result === "error") setError(result);
    if (result !== "saved") return;
    setOptionId("");
    setDoneCount(people.length);
    onAssigned();
  }

  function close() {
    setError(null);
    setDoneCount(null);
    onClear();
  }

  if (people.length === 0 && doneCount === null) return null;
  const hidden = people.filter((person) => person.hidden);
  const closeButton = (
    <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={t("bulk.clear")} disabled={busy} onClick={close}>
      <X className="size-4" aria-hidden />
    </Button>
  );

  return (
    <>
      <section
        aria-label={t("bulk.label")}
        className="sticky bottom-3 z-10 space-y-2 rounded-xl border border-blue-200 bg-white p-3 shadow-lg"
      >
        {people.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-900">
            <Check className="size-4 shrink-0" aria-hidden />
            <p ref={doneRef} role="status" tabIndex={-1} className="grow outline-none">{t("bulk.done", { count: doneCount ?? 0 })}</p>
            {closeButton}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p aria-live="polite" className="grow text-sm font-medium text-neutral-900">{t("bulk.count", { count: people.length })}</p>
              <div className="flex w-full items-center gap-2 max-sm:order-last sm:w-auto">
                <select value={optionId} disabled={busy} aria-label={t("bulk.pick")} className={`${fieldClass} min-w-0 sm:w-56`}
                  onChange={(event) => setOptionId(event.target.value)}>
                  <option value="" disabled>{t("bulk.pick")}</option>
                  {categories.map((category) => (
                    <optgroup key={category.id} label={category.name}>
                      {category.options.map((option) => (
                        <option key={option.id} value={option.id}>{option.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <Button ref={assignRef} type="button" className="sg-button-primary h-10 shrink-0 px-4" disabled={busy || !optionId} onClick={() => void submit(false)}>
                  {t("bulk.assign")}
                </Button>
              </div>
              {closeButton}
            </div>
            {hidden.length > 0 && (
              <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto text-xs text-neutral-700">
                <span>{t("bulk.hidden")}</span>
                {hidden.map((person) => (
                  <button key={person.id} type="button" disabled={busy} aria-label={t("bulk.remove", { name: person.name })} onClick={() => onRemove(person.id)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-full bg-neutral-100 px-2.5 hover:bg-neutral-200">
                    {person.name}
                    <X className="size-3" aria-hidden />
                  </button>
                ))}
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{t(`bulk.${error}`)}</p>}
          </>
        )}
      </section>
      {loss && (
        <StaffDialog titleId="bulk-loss-title" title={t("bulk.label")} closeLabel={t("bulk.close")} size="md" onClose={() => setLoss(null)}>
          <RoomAccessLossPrompt loss={loss} busy={busy} returnTo={assignRef}
            onConfirm={() => void submit(true)} onKeep={() => setLoss(null)} />
        </StaffDialog>
      )}
    </>
  );
}
