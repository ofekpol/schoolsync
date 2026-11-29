"use client";

import type { FormEvent, ReactNode } from "react";

/**
 * A GET form that applies itself when a checkbox or the date changes, so filters need no extra click.
 * Text search still applies on Enter (or the button), not on every key. Without JS it is a plain form.
 */
export function AutoSubmitForm({ action, className, children }: { action: string; className?: string; children: ReactNode }) {
  function onChange(event: FormEvent<HTMLFormElement>) {
    const target = event.target as HTMLInputElement;
    if (target.type === "search" || target.type === "text") return;
    if (target.type === "date" && !target.value) return;
    event.currentTarget.requestSubmit();
  }
  return (
    <form method="get" action={action} className={className} onChange={onChange}>
      {children}
    </form>
  );
}
