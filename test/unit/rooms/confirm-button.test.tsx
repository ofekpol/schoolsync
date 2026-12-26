import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmButton } from "@/components/rooms/ConfirmButton";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

describe("ConfirmButton", () => {
  afterEach(cleanup);

  it("tells the caller each time it starts asking, so a choice shown with the question starts fresh", () => {
    const onAsk = vi.fn();
    render(<ConfirmButton question="cancel?" confirmLabel="yes" onConfirm={vi.fn()} onAsk={onAsk}>cancel</ConfirmButton>);
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "keep" }));
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    expect(onAsk).toHaveBeenCalledTimes(2);
  });

  it("closes only the question on Escape, not the panel around it", () => {
    const onOuterKey = vi.fn();
    render(
      <div onKeyDown={onOuterKey}>
        <ConfirmButton question="cancel?" confirmLabel="yes" onConfirm={vi.fn()}>cancel</ConfirmButton>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "keep" }), { key: "Escape" });
    expect(screen.queryByText("cancel?")).toBeNull();
    expect(onOuterKey).not.toHaveBeenCalled();
  });

  it("asks one question at a time", () => {
    render(
      <>
        <ConfirmButton question="first?" confirmLabel="yes" onConfirm={vi.fn()}>one</ConfirmButton>
        <ConfirmButton question="second?" confirmLabel="yes" onConfirm={vi.fn()}>two</ConfirmButton>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "one" }));
    fireEvent.click(screen.getByRole("button", { name: "two" }));
    expect(screen.queryByText("first?")).toBeNull();
    expect(screen.getByText("second?")).toBeInTheDocument();
  });
});
