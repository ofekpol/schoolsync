import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoomAccessLossPrompt } from "@/components/admin/RoomAccessLossPrompt";
import { RoomDayBooking } from "@/components/rooms/RoomDayBooking";
import messages from "@/messages/he.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const he = (children: React.ReactNode) =>
  render(<NextIntlClientProvider locale="he" timeZone="Asia/Jerusalem" messages={{ rooms: messages.rooms, recurrence: messages.recurrence, roomAccessLoss: messages.roomAccessLoss }}>{children}</NextIntlClientProvider>);

/** The real Hebrew messages: these are about what the sentences say. */
describe("what a room message says", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("a weekly booking names the room, the repeat and the periods, before and after saving", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ seriesId: "s", booked: ["2026-12-23", "2026-12-30"], skipped: [] }, { status: 201 })));
    const onBooked = vi.fn();
    he(
      <RoomDayBooking roomId="r" roomName="ספרייה" date="2026-12-23" dateLabel="יום רביעי, 23 בדצמבר"
        periods={[{ period: 2, start: "08:50", end: "09:35" }]} cells={[{ period: 2, state: "free", released: false, over: false }]}
        initialPeriod={2} canManage={false} readOnly={false} onChanged={vi.fn()} onBooked={onBooked} onEditing={vi.fn()} maxRepeatUntil="2027-01-20" />,
    );
    const once = "ספרייה · יום רביעי, 23 בדצמבר · שיעור 2 (⁦08:50–\u206009:35⁩)";
    const weekly = "ספרייה · יום רביעי, כל שבוע, עד 20 בינואר · שיעור 2 (⁦08:50–\u206009:35⁩)";
    expect(screen.getByText(once)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "חוזר כל שבוע" }));
    expect(screen.getByText(weekly)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "הזמנה" }));
    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(expect.objectContaining({ detail: weekly })));
    expect(onBooked.mock.calls[0][0].series.booked).toHaveLength(2);
  });

  it("the loss prompt mentions bookings only when some will be canceled", () => {
    const show = (bookingCount: number) =>
      he(<RoomAccessLossPrompt loss={{ staffCount: 1, bookingCount }} busy={false} returnTo={{ current: null }} onConfirm={vi.fn()} onKeep={vi.fn()} />);
    show(0);
    expect(screen.getByText("איש צוות אחד יאבד הרשאה לחדרים.")).toBeInTheDocument();
    cleanup();
    show(1);
    expect(screen.getByText(/הזמנת חדר עתידית אחת תבוטל/)).toBeInTheDocument();
  });
});
