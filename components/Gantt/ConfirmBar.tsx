"use client";

import { AlertTriangle } from "lucide-react";

/**
 * In-dialog confirmation for a destructive action. Replaces window.confirm():
 * it keeps the page's look, reads in Hebrew RTL, and the safe choice ("keep")
 * stays the default focus so an accidental Enter does nothing harmful.
 */
export function ConfirmBar({
  message,
  confirmLabel,
  cancelLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      className="sg-rise mx-4 mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950"
    >
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
        <span>{message}</span>
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="sg-press h-8 rounded-lg border border-black/[0.1] bg-white px-3.5 text-[13px] font-medium text-[var(--sg-ink)]"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="sg-press h-8 rounded-lg bg-red-600 px-3.5 text-[13px] font-semibold text-white shadow-[0_4px_10px_rgb(220_38_38/25%)] hover:bg-red-700 disabled:opacity-60"
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
