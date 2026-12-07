"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";

export type SeriesScope = "one" | "series";

interface ScopeChoiceProps {
  value: SeriesScope;
  onChange: (scope: SeriesScope) => void;
}

/** "Only this occurrence" (default) or "the whole series", for cancel and edit of a series occurrence. */
export function ScopeChoice({ value, onChange }: ScopeChoiceProps) {
  const t = useTranslations("recurrence");
  const name = useId();
  return (
    <fieldset className="space-y-1.5 text-sm">
      <legend className="mb-1 font-medium text-[var(--sg-ink)]">{t("scopeLegend")}</legend>
      {(["one", "series"] as const).map((scope) => (
        <label key={scope} className="flex items-center gap-2">
          <input
            type="radio"
            name={name}
            checked={value === scope}
            aria-label={t(scope === "one" ? "scopeOne" : "scopeSeries")}
            onChange={() => onChange(scope)}
          />
          <span>{t(scope === "one" ? "scopeOne" : "scopeSeries")}</span>
        </label>
      ))}
    </fieldset>
  );
}
