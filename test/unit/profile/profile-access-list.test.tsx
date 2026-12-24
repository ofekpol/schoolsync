import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileAccessList } from "@/components/profile/ProfileAccessList";
import { ownCategories, type ProfileAccess } from "@/lib/profile/access";
import type { ProfileCategory } from "@/lib/validations/profile";
import he from "@/messages/he.json";

vi.mock("server-only", () => ({}));

function rows(access: ProfileAccess) {
  render(
    <NextIntlClientProvider locale="he" messages={{ profile: { access: he.profile.access } }} timeZone="Asia/Jerusalem">
      <ProfileAccessList access={access} />
    </NextIntlClientProvider>,
  );
  return screen.queryAllByRole("link").map((link) => [link.getAttribute("href"), link.textContent]);
}

describe("ProfileAccessList", () => {
  afterEach(cleanup);

  it("links each screen with what the person can do there, and the limits of it", () => {
    expect(rows({ calendar: { edit: true, grades: [10], types: [{ labelHe: "טיול", labelEn: "Trip" }] }, rooms: "book", staff: false })).toEqual([
      ["/dashboard", "לוח אירועים · עריכה · שכבה י · טיול"],
      ["/rooms", "חדרים · הזמנה"],
    ]);
  });

  it("leaves out screens the person or the school does not have", () => {
    expect(rows({ calendar: { edit: false, grades: [], types: [] }, staff: false })).toEqual([["/dashboard", "לוח אירועים · צפייה"]]);
    cleanup();
    expect(rows({ rooms: "manage", staff: true })).toEqual([["/rooms", "חדרים · ניהול"], ["/admin/staff", "צוות · ניהול"]]);
  });
});

describe("ownCategories", () => {
  const category = (id: string, adminAssigned: boolean): ProfileCategory => ({
    id, name: id, multiSelect: true, required: false, adminAssigned, sortOrder: 0,
    options: [{ id: `${id}-1`, label: "x", sortOrder: 0, permissions: [] }],
  });

  it("hides an admin-assigned category nothing is held in, and keeps self-service ones", () => {
    const all = [category("self", false), category("held", true), category("empty", true)];
    expect(ownCategories(all, ["held-1"]).map((c) => c.id)).toEqual(["self", "held"]);
  });
});
