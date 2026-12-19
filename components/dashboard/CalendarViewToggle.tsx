"use client";

import type { CSSProperties } from "react";

export interface ViewOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Segmented view switch. One pill glides under the active option
 * (see .sg-segmented in globals.css), so the choice reads as a single
 * control instead of two competing buttons.
 */
export function CalendarViewToggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ViewOption<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  const index = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );
  const style = {
    "--sg-seg-index": index,
    "--sg-seg-count": options.length,
  } as CSSProperties;

  return (
    <div role="group" aria-label={label} className="sg-segmented" style={style}>
      <span aria-hidden="true" className="sg-segmented-pill" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
