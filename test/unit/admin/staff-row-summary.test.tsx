import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffRowItem, type StaffRow } from "@/components/admin/StaffRowItem";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values && "count" in values ? `${key}:${String(values.count)}` : key,
}));

const EDITOR: StaffRow = {
  id: "s1", email: "a@test", fullName: "דנה", role: "editor", deactivatedAt: null, gradeScopes: [10], eventTypeScopes: [],
};

function renderRow(row: StaffRow, roomPower: "manage" | "book" | null) {
  render(
    <ul>
      <StaffRowItem row={row} eventTypes={[]} busyId={null} readOnly labels={[]} missingLabel={false} showLabels={false}
        roomPower={roomPower} onEdit={vi.fn()} onDeactivate={vi.fn()} />
    </ul>,
  );
}

describe("collapsed staff row", () => {
  afterEach(cleanup);

  it("counts room booking as one more permission of an editor", () => {
    renderRow(EDITOR, "book");
    expect(screen.getByText("details.scopeCount:2")).toBeInTheDocument();
  });

  it("counts managing rooms as one permission, not two", () => {
    renderRow(EDITOR, "manage");
    expect(screen.getByText("details.scopeCount:2")).toBeInTheDocument();
  });

  it("does not say an editor with only room booking has no permissions", () => {
    renderRow({ ...EDITOR, gradeScopes: [] }, "book");
    expect(screen.getByText("details.scopeCount:1")).toBeInTheDocument();
  });

  it("names the room power beside view-only for a viewer", () => {
    renderRow({ ...EDITOR, role: "viewer", gradeScopes: [] }, "book");
    expect(screen.getByText("viewOnly · details.roomsBook")).toBeInTheDocument();
  });

  it("stays as it was without a room power", () => {
    renderRow(EDITOR, null);
    expect(screen.getByText("details.scopeCount:1")).toBeInTheDocument();
  });
});
