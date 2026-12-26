import { test, expect } from "@playwright/test";
import { DEMO_SCHOOL_ACCESS_TOKEN } from "../../db/demo-school";

test.skip(
  !process.env.DATABASE_URL && !process.env.PLAYWRIGHT_BASE_URL,
  "DATABASE_URL or a deployment required",
);

/** The sheet first shows when printing starts; an entrance animation then printed a blank month. */
test("PRINT: the printed month shows its days at once, without an entrance animation", async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(`/schedule?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);

  await expect(async () => {
    await page.getByRole("button", { name: "ייצוא" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("dialog").getByRole("button", { name: /הדפס/ }).click();
  await page.getByRole("dialog").filter({ has: page.getByRole("combobox") }).getByRole("button", { name: /הדפס/ }).click();

  await page.emulateMedia({ media: "print" });
  const days = page.locator(".print-calendar-sheet .calendar-day");
  await expect(days.first()).toBeVisible();
  await expect(page.locator(".print-calendar-sheet .sg-rise")).toHaveCSS("animation-name", "none");
  await expect(days.first()).toHaveCSS("outline-style", "solid");
});
