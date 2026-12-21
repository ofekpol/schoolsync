import { useRef, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomAccessLossPrompt } from "@/components/admin/RoomAccessLossPrompt";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

/** A locked form, like the category editor and the staff edit form. */
function LockedForm() {
  const [asking, setAsking] = useState(false);
  const save = useRef<HTMLButtonElement>(null);
  return (
    <>
      <fieldset disabled={asking}>
        <button type="button" ref={save} onClick={() => setAsking(true)}>save</button>
      </fieldset>
      <button type="button" onClick={() => setAsking(false)}>elsewhere</button>
      {asking && (
        <RoomAccessLossPrompt loss={{ staffCount: 1, bookingCount: 2 }} busy={false} returnTo={save}
          onConfirm={vi.fn()} onKeep={() => setAsking(false)} />
      )}
    </>
  );
}

describe("RoomAccessLossPrompt", () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(<LockedForm />);
    fireEvent.click(screen.getByRole("button", { name: "save" }));
  });
  afterEach(cleanup);

  it("scrolls into view and focuses the safe answer", () => {
    expect(scrollIntoView.mock.contexts).toEqual([screen.getByRole("alert")]);
    expect(screen.getByRole("button", { name: "keep" })).toHaveFocus();
  });

  it("gives focus back to the unlocked control when the admin keeps things as they are", () => {
    fireEvent.click(screen.getByRole("button", { name: "keep" }));
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
  });

  it("leaves focus alone when the admin has already moved on", () => {
    const elsewhere = screen.getByRole("button", { name: "elsewhere" });
    elsewhere.focus();
    fireEvent.click(elsewhere);
    expect(elsewhere).toHaveFocus();
  });
});
