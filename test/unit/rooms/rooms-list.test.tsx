import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomsList } from "@/components/rooms/RoomsList";

vi.mock("next-intl", () => ({
  useLocale: () => "he",
  useTranslations: () => (key: string, values?: Record<string, unknown>) => (values?.name ? `${key} ${String(values.name)}` : key),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const rooms = ["a", "b", "c"].map((name, i) => ({ id: `id-${name}`, name, sortOrder: i + 1 }));
const fetchMock = vi.fn();
const sentOrder = (call: number) => JSON.parse(String((fetchMock.mock.calls[call][1] as RequestInit).body)).ids;

describe("RoomsList", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("counts every quick press of up, and saves the final order", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    render(<RoomsList rooms={rooms} archived={[]} />);
    const up = () => fireEvent.click(screen.getByRole("button", { name: "manage.moveUp c" }));
    up();
    up();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sentOrder(1)).toEqual(["id-c", "id-a", "id-b"]);
  });

  it("asks for a name instead of sending spaces", () => {
    render(<RoomsList rooms={rooms} archived={[]} />);
    fireEvent.change(screen.getByPlaceholderText("manage.roomName"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "manage.addRoom" }));
    expect(screen.getByRole("alert")).toHaveTextContent("manage.nameRequired");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists what blocks archiving, with links, and how many more there are", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      error: "room_in_use",
      details: { weekly: [{ day: 0, period: 3, label: "ז1" }], bookings: [{ date: "2026-12-27", first: 1, last: 2, name: "דנה" }], more: 4 },
    }), { status: 409 }));
    render(<RoomsList rooms={rooms} archived={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "manage.archiveRoom a" }));
    fireEvent.click(screen.getByRole("button", { name: "manage.archive" }));
    const links = await screen.findAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/rooms/manage?tab=slots&room=id-a&cell=0-3", "/rooms?date=2026-12-27&room=id-a",
    ]);
    expect(screen.getByText("moreBlockers")).toBeInTheDocument();
  });
});
