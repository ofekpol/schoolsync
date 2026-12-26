"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";

export type SeriesScope = "one" | "series";

interface ScopeChoiceProps<Scope extends string> {
  value: Scope;
  onChange: (scope: Scope) => void;
  options: { value: Scope; label: string }[];
  /** The question, when "applies to what?" is too general. */
  legend?: string;
}

/** What a cancel or an edit of one series occurrence applies to. */
export function ScopeChoice<Scope extends string>({ value, onChange, options, legend }: ScopeChoiceProps<Scope>) {
  const t = useTranslations("recurrence");
  const name = useId();
  return (
    <fieldset className="space-y-1.5 text-sm">
      <legend className="mb-1 font-medium text-[var(--sg-ink)]">{legend ?? t("scopeLegend")}</legend>
      {options.map(({ value: scope, label }) => (
        <label key={scope} className="flex items-center gap-2">
          <input
            type="radio"
            name={name}
            checked={value === scope}
            onChange={() => onChange(scope)}
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
