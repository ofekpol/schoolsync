import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlotConflicts } from "@/components/rooms/SlotConflicts";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
  useLocale: () => "en",
}));

const conflicts = Array.from({ length: 7 }, (_, i) => ({
  groupId: `00000000-0000-4000-8000-00000000000${i}`, date: `2026-12-1${i}`, first: 2, last: 3, name: `Teacher ${i}`,
}));

describe("SlotConflicts", () => {
  afterEach(cleanup);

  it("names who and when, says how many more there are, and reports the choice", () => {
    const onChoose = vi.fn();
    render(<SlotConflicts conflicts={conflicts} busy={false} onChoose={onChoose} />);
    expect(screen.getByText(/Teacher 0/)).toBeInTheDocument();
    expect(screen.getByText("manage.moreConflicts 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /conflictsKeep/ }));
    fireEvent.click(screen.getByRole("button", { name: /conflictsCancel/ }));
    expect(onChoose.mock.calls).toEqual([["keep"], ["cancel"]]);
  });
});
