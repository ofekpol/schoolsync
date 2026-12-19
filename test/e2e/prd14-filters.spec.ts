import { test, expect } from "@playwright/test";
import { DEMO_SCHOOL_PATH } from "../../db/demo-school";

/**
 * PRD §14 — Output views: "Filter state persists across views and is
 * preserved in the URL." Focusing a grade writes `?grades=` and survives a
 * weekly/monthly switch. Uses the demo seed.
 */
test.skip(
  process.env.ADMIN_E2E !== "1" || !process.env.DATABASE_URL,
  "ADMIN_E2E=1 and DATABASE_URL required — skipping DB+auth filter e2e",
);

test("FILTERS-PRD14: grade focus round-trips through the URL across views", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(DEMO_SCHOOL_PATH);
  const ten = page.getByRole("button", { name: "סמן שכבה י" });
  // Clicks before hydration do nothing; retry until the pill reacts.
  await expect(async () => {
    if (await ten.getAttribute("aria-pressed") !== "true") await ten.click();
    await expect(page).toHaveURL(/grades=10/, { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  await page.getByRole("button", { name: "תצוגה שבועית" }).click();
  await expect(page).toHaveURL(/view=weekly/);
  await expect(page).toHaveURL(/grades=10/);
  await expect(ten).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByRole("button", { name: "סמן שכבה י" })).toHaveAttribute("aria-pressed", "true");
});
