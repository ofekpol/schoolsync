import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategoryEditor } from "@/components/profile/CategoryEditor";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { name?: string }) =>
    values?.name ? `${key} ${values.name}` : key,
}));

const ROLE = {
  name: "תפקיד",
  multiSelect: false,
  required: false,
  options: [{ id: "00000000-0000-0000-0000-0000000000d1", label: "מורה" }],
};

describe("CategoryEditor permissions", () => {
  afterEach(cleanup);

  it("shows permission choices only for an admin-assigned category and sends them", async () => {
    const onSave = vi.fn().mockResolvedValue(null);
    render(<CategoryEditor initial={ROLE} isNew={false} onSave={onSave} onCancel={vi.fn()} />);
    expect(screen.queryByRole("group", { name: /groupLabel/ })).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "adminAssigned" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "rooms.book" }));
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    // Flipping "admin only" on an existing category asks first.
    expect(await screen.findByText("flipOnWarning")).toBeInTheDocument();
    expect(onSave.mock.calls.map(([, mode]) => mode)).toEqual(["preview"]);
    fireEvent.click(screen.getByRole("button", { name: "flipConfirm" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][1]).toBe("save");
    expect(onSave.mock.calls[1][0]).toMatchObject({
      adminAssigned: true,
      options: [{ label: "מורה", permissions: ["rooms.book"] }],
    });
  });

  it("drops permissions when the category stops being admin-assigned", async () => {
    const onSave = vi.fn().mockResolvedValue(null);
    const initial = {
      ...ROLE,
      adminAssigned: true,
      options: [{ ...ROLE.options[0], permissions: ["rooms.manage" as const] }],
    };
    render(<CategoryEditor initial={initial} isNew={false} onSave={onSave} onCancel={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: "rooms.manage" })).toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "adminAssigned" }));
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    expect(await screen.findByText("flipOffWarning")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "flipConfirm" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0]).toMatchObject({
      adminAssigned: false,
      options: [{ label: "מורה", permissions: [] }],
    });
  });
});

describe("CategoryEditor implied permission", () => {
  afterEach(cleanup);

  it("shows booking as included once managing is ticked", () => {
    const initial = { ...ROLE, adminAssigned: true, options: [{ ...ROLE.options[0], permissions: ["rooms.manage" as const] }] };
    render(<CategoryEditor initial={initial} isNew={false} onSave={vi.fn()} onCancel={vi.fn()} />);
    const book = screen.getByRole("checkbox", { name: /rooms.book/ });
    expect(book).toBeChecked();
    expect(book).toBeDisabled();
  });
});

describe("CategoryEditor booking kept under managing", () => {
  afterEach(cleanup);

  it("keeps booking ticked after managing is ticked and unticked again", () => {
    const initial = { ...ROLE, adminAssigned: true, options: [{ ...ROLE.options[0], permissions: [] }] };
    render(<CategoryEditor initial={initial} isNew={false} onSave={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /rooms.book/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /rooms.manage/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /rooms.manage/ }));
    expect(screen.getByRole("checkbox", { name: /rooms.book/ })).toBeChecked();
  });
});

describe("CategoryEditor option rows", () => {
  afterEach(cleanup);

  it("moves focus into a newly added option row", () => {
    render(<CategoryEditor initial={ROLE} isNew={false} onSave={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "addOption" }));
    expect(document.activeElement).toBe(screen.getAllByRole("textbox", { name: "optionNumber" }).at(-1));
  });
});
