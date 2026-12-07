import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SeriesResult } from "@/components/rooms/SeriesResult";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
  useLocale: () => "en",
}));

describe("SeriesResult", () => {
  afterEach(cleanup);

  it("counts the booked dates and names each skipped date with its reason", () => {
    render(
      <SeriesResult
        booked={["2026-12-01", "2026-12-08", "2026-12-22"]}
        skipped={[{ date: "2026-12-15", reason: "booked" }]}
      />,
    );
    expect(screen.getByText("seriesBooked 3")).toBeInTheDocument();
    expect(screen.getByText("December 15 — skip.booked")).toBeInTheDocument();
  });

  it("lists nothing skipped when every date was booked", () => {
    render(<SeriesResult booked={["2026-12-01"]} skipped={[]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
