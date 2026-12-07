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
});
