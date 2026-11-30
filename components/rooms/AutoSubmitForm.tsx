"use client";

import { useEffect, useRef, type FormEvent, type ReactNode } from "react";

const DATE_SETTLE_MS = 900;
/** The control that triggered the last apply, so focus can return to it after the page reloads. */
const FOCUS_KEY = "rooms-filter-focus";

function controlKey(input: HTMLInputElement): string {
  return `${input.name}:${input.type === "checkbox" ? input.value : ""}`;
}

/**
 * A GET form that applies itself when a checkbox or the date changes, so filters need no extra click.
 * Search applies on Enter (or the button). A typed date waits until it settles, so typing a date
 * segment by segment doesn't jump. Empty fields are left out of the URL, and after the reload focus
 * returns to the control that was changed. Without JS it is a plain form.
 */
export function AutoSubmitForm({ action, className, children }: { action: string; className?: string; children: ReactNode }) {
  const formRef = useRef<HTMLFormElement>(null);
  const dateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fields left out of the URL are disabled just before submit; a page restored by Back must get them back.
  useEffect(() => {
    const enable = () => formRef.current?.querySelectorAll("input:disabled").forEach((input) => {
      (input as HTMLInputElement).disabled = false;
    });
    window.addEventListener("pageshow", enable);
    return () => window.removeEventListener("pageshow", enable);
  }, []);

  useEffect(() => {
    let key: string | null = null;
    try {
      key = sessionStorage.getItem(FOCUS_KEY);
      sessionStorage.removeItem(FOCUS_KEY);
    } catch {
      return;
    }
    if (!key) return;
    const [name, value] = key.split(":");
    const selector = value ? `input[name="${name}"][value="${value}"]` : `input[name="${name}"]`;
    formRef.current?.querySelector<HTMLInputElement>(selector)?.focus();
  }, []);

  function apply(form: HTMLFormElement, from?: HTMLInputElement) {
    if (from) {
      try {
        sessionStorage.setItem(FOCUS_KEY, controlKey(from));
      } catch {
        // Focus restore is a convenience; without storage the filter still applies.
      }
    }
    form.requestSubmit();
  }

  function onChange(event: FormEvent<HTMLFormElement>) {
    const target = event.target as HTMLInputElement;
    const form = event.currentTarget;
    if (target.type === "search" || target.type === "text") return;
    if (target.type === "date") {
      if (dateTimer.current) clearTimeout(dateTimer.current);
      if (target.value) dateTimer.current = setTimeout(() => apply(form, target), DATE_SETTLE_MS);
      return;
    }
    apply(form, target);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    // Leave empty fields out of the URL ("?q=&date=…" → "?date=…").
    for (const input of Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input[name]"))) {
      if (input.type !== "checkbox" && input.value === "") input.disabled = true;
    }
  }

  return (
    <form ref={formRef} method="get" action={action} className={className} onChange={onChange} onSubmit={onSubmit}>
      {children}
    </form>
  );
}
