import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StaffTable } from "@/components/admin/StaffTable";
import type { ProfileCategory } from "@/lib/validations/profile";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/RouteProgress", () => ({ useRouteProgress: () => vi.fn() }));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
}));

const person = (id: string, fullName: string, deactivated = false) => ({
  id, email: `${id}@test`, fullName, role: "viewer" as const, deactivatedAt: deactivated ? "2026-01-01" : null, gradeScopes: [], eventTypeScopes: [],
});
const STAFF = [person("s1", "Dana"), person("s2", "Noa"), person("s3", "Gone", true)];
const category = (id: string, adminAssigned: boolean, option: string): ProfileCategory => ({
  id, name: `category ${id}`, multiSelect: true, required: false, adminAssigned, sortOrder: 0,
  options: [{ id: `${id}-o`, label: option, sortOrder: 0, permissions: [] }],
});
const CATEGORIES = [category("role", true, "Teacher"), category("own", false, "Chess")];
const LOSS = { error: "room_access_loss", staffCount: 1, bookingCount: 3 };

const fetchMock = vi.fn();
const respond = (status: number, body?: unknown) => fetchMock.mockResolvedValueOnce(new Response(body ? JSON.stringify(body) : null, { status }));
const sent = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body);
const tick = (name: string) => screen.getByRole("checkbox", { name: `bulk.select ${name}` });
const bar = () => screen.getByRole("region", { name: "bulk.label" });

function open(props: Partial<Parameters<typeof StaffTable>[0]> = {}) {
  render(<StaffTable initialStaff={STAFF} eventTypes={[]} categories={CATEGORIES} {...props} />);
  return userEvent.setup();
}

describe("assigning a label to several staff", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    refresh.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("sends the chosen label and people, then clears the selection and says so", async () => {
    respond(204);
    const user = open();
    await user.click(screen.getByRole("checkbox", { name: "bulk.selectAll" }));
    expect(screen.getByRole("button", { name: "bulk.assign" })).toBeDisabled();
    await user.selectOptions(within(bar()).getByRole("combobox"), "Teacher");
    await user.click(screen.getByRole("button", { name: "bulk.assign" }));
    expect(await screen.findByText("bulk.done 2")).toHaveFocus();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/admin/staff/labels");
    expect(sent(0)).toEqual({ optionId: "role-o", staffIds: ["s1", "s2"] });
    expect(tick("Dana")).not.toBeChecked();
    expect(refresh).toHaveBeenCalled();
  });

  it("offers only admin-assigned labels", async () => {
    const user = open();
    await user.click(tick("Dana"));
    expect(within(bar()).getByRole("option", { name: "Teacher" })).toBeInTheDocument();
    expect(within(bar()).queryByRole("option", { name: "Chess" })).toBeNull();
  });

  it("selects only the people shown, and names whoever a filter hides", async () => {
    const user = open();
    const search = screen.getByRole("textbox", { name: "searchStaff" });
    await user.type(search, "Dana");
    await user.click(screen.getByRole("checkbox", { name: "bulk.selectAll" }));
    expect(within(bar()).getByText("bulk.count 1")).toBeInTheDocument();
    expect(within(bar()).queryByRole("button", { name: "bulk.remove Dana" })).toBeNull();
    await user.clear(search);
    await user.type(search, "Noa");
    const hidden = within(bar()).getByRole("button", { name: "bulk.remove Dana" });
    expect(screen.getByRole("checkbox", { name: "bulk.selectAll" })).not.toBeChecked();
    await user.click(tick("Noa"));
    expect(within(bar()).getByText("bulk.count 2")).toBeInTheDocument();
    await user.click(hidden);
    expect(within(bar()).getByText("bulk.count 1")).toBeInTheDocument();
  });

  it("asks once before room permissions are lost, and keeps the selection when backing out", async () => {
    respond(409, LOSS);
    respond(409, LOSS);
    respond(204);
    const user = open();
    await user.click(tick("Dana"));
    await user.selectOptions(within(bar()).getByRole("combobox"), "Teacher");
    await user.click(screen.getByRole("button", { name: "bulk.assign" }));
    await user.click(await screen.findByRole("button", { name: "keep" }));
    expect(tick("Dana")).toBeChecked();
    expect(screen.getByRole("button", { name: "bulk.assign" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "bulk.assign" }));
    await user.click(await screen.findByRole("button", { name: /^confirm/ }));
    expect(await screen.findByText("bulk.done 1")).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock.mock.calls[2][0]).toBe("/api/v1/admin/staff/labels?confirmRoomAccessLoss=true");
    expect(sent(2)).toEqual(sent(1));
  });

  it("keeps the selection and explains when the server refuses", async () => {
    respond(400, { error: "unknown_staff" });
    const user = open();
    await user.click(tick("Dana"));
    await user.selectOptions(within(bar()).getByRole("combobox"), "Teacher");
    await user.click(screen.getByRole("button", { name: "bulk.assign" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("bulk.errorChanged");
    expect(tick("Dana")).toBeChecked();
  });

  it("works from the keyboard, and clearing returns focus to the list", async () => {
    const user = open();
    tick("Dana").focus();
    await user.keyboard(" ");
    expect(tick("Dana")).toBeChecked();
    screen.getByRole("button", { name: "bulk.clear" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("region", { name: "bulk.label" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "bulk.selectAll" })).toHaveFocus();
  });

  it("does not offer deactivated people, nor anything without a label to assign", async () => {
    const user = open();
    await user.selectOptions(screen.getByLabelText("filterByStatus"), "all");
    expect(screen.queryByRole("checkbox", { name: "bulk.select Gone" })).toBeNull();
    cleanup();
    open({ categories: [CATEGORIES[1]] });
    expect(screen.queryByRole("checkbox")).toBeNull();
    cleanup();
    open({ readOnly: true });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
