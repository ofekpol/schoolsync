import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeaveGuard } from "@/components/rooms/LeaveGuard";

const push = vi.fn();
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("LeaveGuard", () => {
  afterEach(() => {
    cleanup();
    push.mockReset();
  });

  it("asks before an in-app link leaves, and goes there only on request", () => {
    const onLinkClick = vi.fn();
    render(<><a href="/rooms?date=2026-12-27" onClick={onLinkClick}>back</a><LeaveGuard /></>);
    fireEvent.click(screen.getByText("back"));
    expect(onLinkClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("manage.leaveNo"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByText("back"));
    fireEvent.click(screen.getByText("manage.leaveYes"));
    expect(push).toHaveBeenCalledWith("/rooms?date=2026-12-27");
  });

  it("lets new-tab links and links within the page through", () => {
    render(<><a href="/rooms" target="_blank" onClick={(e) => e.preventDefault()}>new</a><a href="#main">skip</a><LeaveGuard /></>);
    fireEvent.click(screen.getByText("new"));
    fireEvent.click(screen.getByText("skip"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before the browser's Back leaves, where the Navigation API exists", () => {
    const navigation = Object.assign(new EventTarget(), { traverseTo: vi.fn() });
    vi.stubGlobal("navigation", navigation);
    render(<LeaveGuard />);
    const back = Object.assign(new Event("navigate", { cancelable: true }), {
      navigationType: "traverse",
      destination: { key: "previous", url: "http://localhost/rooms" },
    });
    act(() => void navigation.dispatchEvent(back));
    expect(back.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByText("manage.leaveYes"));
    expect(navigation.traverseTo).toHaveBeenCalledWith("previous");
    vi.unstubAllGlobals();
  });
});
