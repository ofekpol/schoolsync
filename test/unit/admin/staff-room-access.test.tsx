import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StaffTable } from "@/components/admin/StaffTable";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/RouteProgress", () => ({ useRouteProgress: () => vi.fn() }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const fetchMock = vi.fn();
const LOSS = { error: "room_access_loss", staffCount: 1, bookingCount: 3 };
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
const PERSON = {
  id: "s1", email: "a@test", fullName: "Dana", role: "admin" as const, deactivatedAt: null, gradeScopes: [], eventTypeScopes: [],
};

describe("StaffTable room permission warning", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("alert", vi.fn());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function open() {
    const user = userEvent.setup();
    render(<StaffTable initialStaff={[PERSON]} eventTypes={[]} />);
    await user.click(screen.getByRole("button", { name: "details.toggle" }));
    return user;
  }

  it("asks before a deactivation that takes room permissions away", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409)).mockResolvedValueOnce(json({ ok: true }, 200));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "deactivate Dana" }));
    expect(await screen.findByText("warning")).toBeInTheDocument();
    expect(alert).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "confirm" }));
    await waitFor(() => expect(screen.queryByText("warning")).toBeNull());
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/admin/staff/s1?confirmRoomAccessLoss=true");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ deactivated: true });
  });

  it("re-sends the same edit once confirmed", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409)).mockResolvedValueOnce(json({ ok: true }, 200));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "edit Dana" }));
    await user.selectOptions(screen.getByLabelText("role"), "viewer");
    await user.click(screen.getByRole("button", { name: "save" }));
    await user.click(await screen.findByRole("button", { name: "confirm" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ role: "viewer", fullName: "Dana" });
  });

  it("backing out changes nothing", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "deactivate Dana" }));
    const keep = await screen.findByRole("button", { name: "keep" });
    expect(keep).toHaveFocus();
    await user.click(keep);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "deactivate Dana" })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("backing out of an edit keeps what the admin typed", async () => {
    fetchMock.mockResolvedValueOnce(json(LOSS, 409));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "edit Dana" }));
    await user.clear(screen.getByLabelText("fullName"));
    await user.type(screen.getByLabelText("fullName"), "Dana New");
    await user.selectOptions(screen.getByLabelText("role"), "viewer");
    await user.click(screen.getByRole("button", { name: "save" }));
    await screen.findByText("warning");
    expect(screen.getByRole("button", { name: "keep" })).toHaveFocus();
    expect(screen.getByLabelText("fullName")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "keep" }));
    expect(screen.getByLabelText("fullName")).toHaveValue("Dana New");
    expect(screen.getByLabelText("fullName")).toBeEnabled();
    expect(screen.getByLabelText("role")).toHaveValue("viewer");
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
  });

  it("still names the last-admin refusal", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "last_admin" }, 409));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "deactivate Dana" }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("lastAdminError"));
  });
});
