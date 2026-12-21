import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WeeklyRule } from "@/lib/recurrence";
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

  it("turns on as every week (on the start's weekday) until the year end", () => {
    const onChange = vi.fn();
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={null} onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "repeat" }));
    expect(onChange).toHaveBeenLastCalledWith({ days: [], intervalWeeks: 1, until: MAX });
  });

  it("adds a ticked day and keeps the start's weekday ticked and locked", () => {
    const onChange = vi.fn();
    render(<RecurrenceFields startDate={START} maxUntil={MAX} value={{ days: [3], intervalWeeks: 1, until: MAX }} onChange={onChange} />);
    expect(screen.getByRole("checkbox", { name: "Wednesday" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Sunday" }));
    expect(onChange).toHaveBeenLastCalledWith({ days: [0], intervalWeeks: 1, until: MAX });
  });

  it("moves the locked day with the start date instead of keeping the old weekday", () => {
    function Harness() {
      const [start, setStart] = useState("2026-12-07"); // Monday
      const [rule, setRule] = useState<WeeklyRule | null>(null);
      return (
        <>
          <button onClick={() => setStart("2026-12-08")}>move</button>
          <RecurrenceFields startDate={start} maxUntil={MAX} value={rule} onChange={setRule} />
        </>
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("checkbox", { name: "repeat" }));
    fireEvent.click(screen.getByRole("button", { name: "move" }));
    expect(screen.getByRole("checkbox", { name: "Monday" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Tuesday" })).toBeChecked();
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

describe("RecurrenceFields editing a series", () => {
  afterEach(cleanup);

  it("leaves dates canceled on their own out of the count", () => {
    render(<RecurrenceFields startDate={START} maxUntil={MAX} except={["2026-12-16"]}
      value={{ days: [3], intervalWeeks: 1, until: "2026-12-23" }} onChange={vi.fn()} />);
    expect(screen.getByText("summary 2")).toBeInTheDocument();
  });
});

describe("ScopeChoice", () => {
  afterEach(cleanup);

  it("reports the picked scope", () => {
    const onChange = vi.fn();
    const options = [{ value: "one", label: "Only this" }, { value: "series", label: "All of it" }];
    render(<ScopeChoice value="one" onChange={onChange} options={options} />);
    expect(screen.getByRole("radio", { name: "Only this" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "All of it" }));
    expect(onChange).toHaveBeenCalledWith("series");
  });
});
