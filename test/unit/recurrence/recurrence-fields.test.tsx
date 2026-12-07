import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecurrenceFields } from "@/components/recurrence/RecurrenceFields";
import { ScopeChoice } from "@/components/recurrence/ScopeChoice";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
  useLocale: () => "en",
}));

// Wednesday.
const START = "2026-12-09";
const MAX = "2027-06-30";

describe("RecurrenceFields", () => {
  afterEach(cleanup);

  it("turns on as every week on the start's weekday until the year end", () => {
    const onChange = vi.fn();
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "repeat" }));
    expect(onChange).toHaveBeenLastCalledWith({ days: [3], intervalWeeks: 1, until: MAX });
  });

  it("adds a ticked day and keeps the start's weekday ticked and locked", () => {
    const onChange = vi.fn();
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={{ days: [3], intervalWeeks: 1, until: MAX }} onChange={onChange} />);
    expect(screen.getByRole("checkbox", { name: "Wednesday" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sunday" }));
    expect(onChange).toHaveBeenLastCalledWith({ days: [0, 3], intervalWeeks: 1, until: MAX });
  });

  it("turns off to null", () => {
    const onChange = vi.fn();
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={{ days: [3], intervalWeeks: 2, until: MAX }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "repeat" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("counts the occurrences in the summary", () => {
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={{ days: [3], intervalWeeks: 1, until: "2026-12-23" }} onChange={vi.fn()} />);
    expect(screen.getByText(/summary .*3/)).toBeInTheDocument();
  });
});

describe("ScopeChoice", () => {
  afterEach(cleanup);

  it("reports the picked scope", () => {
    const onChange = vi.fn();
    render(<ScopeChoice value="one" onChange={onChange} />);
    expect(screen.getByRole("radio", { name: "scopeOne" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "scopeSeries" }));
    expect(onChange).toHaveBeenCalledWith("series");
  });
});
