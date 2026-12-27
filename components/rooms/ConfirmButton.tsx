"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ASKING = "rooms:asking";

interface Props {
  /** The trigger's visible text (or icon) and its accessible name. */
  children: ReactNode;
  label?: string;
  /** The question, naming exactly what goes ("לבטל את ההזמנה של דנה, שיעורים 3–4?"). */
  question: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className?: string;
  /** Shown with the question, e.g. a choice of what the action applies to. */
  extra?: ReactNode;
  /** Called each time the question opens, e.g. to reset `extra`'s choice. */
  onAsk?: () => void;
}

/** A destructive action that asks in place first: the trigger turns into "question · yes · no". */
export function ConfirmButton({ children, label, question, confirmLabel, onConfirm, disabled, className, extra, onAsk }: Props) {
  const t = useTranslations("rooms");
  const [asking, setAsking] = useState(false);
  const yesRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  // One question at a time: asking here closes any other.
  const id = useId();
  useEffect(() => {
    if (!asking) return;
    document.dispatchEvent(new CustomEvent(ASKING, { detail: id }));
    const close = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setAsking(false);
    };
    document.addEventListener(ASKING, close);
    return () => document.removeEventListener(ASKING, close);
  }, [asking, id]);
  useEffect(() => {
    if (asking) yesRef.current?.focus();
    else if (wasAsking.current) triggerRef.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button ref={triggerRef} type="button" aria-label={label} disabled={disabled} onClick={() => { onAsk?.(); setAsking(true); }}
        className={cn("rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50", className)}>
        {children}
      </button>
    );
  }
  return (
    <span role="group" aria-label={question} className="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-red-50 px-2 py-1 text-xs"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Only the question closes, not the panel it is in.
        e.stopPropagation();
        setAsking(false);
      }}>
      <span className="text-red-900">{question}</span>
      {extra && <span className="basis-full">{extra}</span>}
      <button ref={yesRef} type="button" onClick={async () => { setAsking(false); await onConfirm(); }}
        className="min-h-7 rounded bg-red-700 px-2.5 font-semibold text-white hover:bg-red-800 pointer-coarse:min-h-10">
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="min-h-7 rounded px-2.5 text-neutral-700 hover:bg-white pointer-coarse:min-h-10">
        {t("keep")}
      </button>
    </span>
  );
}
