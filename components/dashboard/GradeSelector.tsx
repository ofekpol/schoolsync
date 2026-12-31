"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatGradeLabel } from "@/lib/grades";
import { gradeSwatch, type GradeColorMap } from "@/lib/grade-colors";

interface Props {
  grades: number[];
  selected: number[];
  gradeColors: GradeColorMap;
  onChange: (next: number[]) => void;
}

/**
 * Multi-select grade focus. Clicking a grade toggles it; there is no
 * "select all" — an empty selection already means every grade is shown.
 * Each button carries its grade color so users learn the color mapping.
 */
export function GradeSelector({ grades, selected, gradeColors, onChange }: Props) {
  const t = useTranslations("dashboard");

  function toggle(grade: number) {
    const next = selected.includes(grade)
      ? selected.filter((item) => item !== grade)
      : [...selected, grade].sort((a, b) => a - b);
    onChange(next);
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="text-sm font-medium text-neutral-600">{t("gradeFilterLabel")}</span>
      <div className="flex gap-1.5 overflow-x-auto overflow-y-hidden">
        {grades.map((grade) => {
          const active = selected.includes(grade);
          const swatch = gradeSwatch(gradeColors, grade);
          return (
            <button
              key={grade}
              type="button"
              onClick={() => toggle(grade)}
              aria-pressed={active}
              aria-label={t("gradeFilterOption", { grade: formatGradeLabel(grade) })}
              className="sg-press inline-flex h-9 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full border-2 px-3 text-sm font-semibold"
              style={
                active
                  ? { backgroundColor: swatch.fill, borderColor: swatch.ink, color: swatch.ink }
                  : { backgroundColor: "#ffffff", borderColor: "#E2DFD7", color: "#1d1d1b" }
              }
            >
              {active ? (
                <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: swatch.accent }}
                />
              )}
              {formatGradeLabel(grade)}
            </button>
          );
        })}
      </div>
      {selected.length === 0 ? (
        <span className="text-[13px] text-[var(--sg-ink-soft)]">{t("gradeSelectionHint")}</span>
      ) : (
        <button
          type="button"
          onClick={() => onChange([])}
          className="h-9 px-2 text-sm font-medium text-blue-700 underline-offset-2 hover:underline"
        >
          {t("clearGradeSelection")}
        </button>
      )}
    </div>
  );
}
