import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CategoryManager } from "@/components/profile/CategoryManager";
import type { ArchivedCategory, ProfileCategory } from "@/lib/validations/profile";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const ROLE: ProfileCategory = {
  id: "c1", name: "תפקיד", multiSelect: true, required: false, adminAssigned: true, sortOrder: 1,
  options: [{ id: "00000000-0000-0000-0000-0000000000d1", label: "מורה", sortOrder: 0, permissions: ["rooms.book"] }],
};
const OLD: ArchivedCategory = { id: "c2", name: "ישן", options: ROLE.options, holderCount: 3 };
const LOSS = { error: "room_access_loss", staffCount: 4, bookingCount: 7 };
const URL = "/api/v1/admin/categories";
const fetchMock = vi.fn();
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
const urls = () => fetchMock.mock.calls.map(([url]) => url);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("CategoryManager room permission warning", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("archives only after the admin confirms the counts", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409)).mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("archiveNamed תפקיד");
    expect(await screen.findByText("warning 4 7")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("confirmArchive תפקיד");
    expect(screen.queryByRole("button", { name: "archive" })).toBeNull();
    expect(screen.getByText("תפקיד")).toBeInTheDocument();
    click("confirm 7");
    await waitFor(() => expect(screen.queryByText("תפקיד")).toBeNull());
    expect(urls()).toEqual([`${URL}/c1?previewRoomAccessLoss=true`, `${URL}/c1?confirmRoomAccessLoss=true`]);
  });

  it("asks the plain question when nobody loses a permission", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("archiveNamed תפקיד");
    await screen.findByText("confirmArchive תפקיד");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "cancel" })).toHaveFocus();
    click("cancel");
    expect(screen.getByRole("button", { name: "archiveNamed תפקיד" })).toHaveFocus();
    click("archiveNamed תפקיד");
    await screen.findByText("confirmArchive תפקיד");
    click("archive");
    await waitFor(() => expect(screen.queryByText("תפקיד")).toBeNull());
    expect(urls()).toEqual([`${URL}/c1?previewRoomAccessLoss=true`, `${URL}/c1?previewRoomAccessLoss=true`, `${URL}/c1`]);
  });

  it("asks once when switching to self-service takes permissions away", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409)).mockResolvedValueOnce(json({ ...ROLE, adminAssigned: false }, 200));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("editNamed תפקיד");
    fireEvent.click(screen.getByRole("checkbox", { name: "adminAssigned" }));
    click("save");
    await screen.findByText("warning 4 7");
    expect(screen.getByRole("alert")).toHaveTextContent("flipOffTitle");
    expect(screen.queryByText(/flipOffWarning/)).toBeNull();
    click("confirm 7");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(urls()).toEqual([`${URL}/c1?previewRoomAccessLoss=true`, `${URL}/c1?confirmRoomAccessLoss=true`]);
  });

  it("shows an error instead of a question when the check itself fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("archiveNamed תפקיד");
    expect(await screen.findByText("errorArchive")).toBeInTheDocument();
    expect(screen.queryByText("confirmArchive תפקיד")).toBeNull();
  });

  it("keeps the category when the admin backs out", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("archiveNamed תפקיד");
    await screen.findByText("warning 4 7");
    click("keep");
    expect(screen.queryByText("warning 4 7")).toBeNull();
    expect(screen.getByRole("button", { name: "archiveNamed תפקיד" })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("locks the edited fields while asking, then saves exactly what was confirmed", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409)).mockResolvedValueOnce(json({ ...ROLE, options: [] }, 200));
    render(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    click("editNamed תפקיד");
    click("removeOption מורה");
    click("save");
    await screen.findByText("warning 4 7");
    expect(screen.getByRole("textbox", { name: "name" })).toBeDisabled();
    click("confirm 7");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(urls()[1]).toBe(`${URL}/c1?confirmRoomAccessLoss=true`);
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
  });
});

describe("CategoryManager archive", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("says who gets labels and permissions back before restoring", async () => {
    fetchMock.mockResolvedValue(json({ ...ROLE, id: "c2", name: "ישן" }, 200));
    render(<CategoryManager initial={[ROLE]} archived={[OLD]} readOnly={false} />);
    click("restoreNamed ישן");
    expect(screen.getByText("restoreWarning 3")).toBeInTheDocument();
    expect(screen.getByText("restorePermissions")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    click("restore");
    await waitFor(() => expect(screen.getByRole("button", { name: "archiveNamed ישן" })).toBeInTheDocument());
    expect(urls()).toEqual([`${URL}/c2/restore`]);
    expect(screen.queryByRole("button", { name: "restoreNamed ישן" })).toBeNull();
  });

  it("explains a taken name", async () => {
    fetchMock.mockResolvedValue(json({ error: "duplicate_name" }, 409));
    render(<CategoryManager initial={[]} archived={[OLD]} readOnly={false} />);
    click("restoreNamed ישן");
    click("restore");
    expect(await screen.findByText("errorRestoreDuplicate")).toBeInTheDocument();
  });

  it("offers no restore in a demo, and no archive section when it is empty", () => {
    const { rerender } = render(<CategoryManager initial={[ROLE]} archived={[OLD]} readOnly />);
    expect(screen.queryByRole("button", { name: "restoreNamed ישן" })).toBeNull();
    rerender(<CategoryManager initial={[ROLE]} archived={[]} readOnly={false} />);
    expect(screen.queryByText(/^archivedTitle/)).toBeNull();
  });
});
