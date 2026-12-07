import { test, expect } from "@playwright/test";

/**
 * Recurring events (docs/superpowers/specs/2026-12-07-recurring-series-design.md):
 * an editor publishes "every Sunday and Wednesday for two weeks", cancels one occurrence,
 * then cancels the rest of the series.
 */
test.skip(
  process.env.ADMIN_E2E !== "1" || !process.env.DATABASE_URL,
  "ADMIN_E2E=1 and DATABASE_URL required — skipping DB+auth recurring e2e",
);

test.use({ storageState: "test/e2e/.auth/editor.json" });

/** The next Sunday after today, YYYY-MM-DD. */
function nextSunday(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + (7 - date.getUTCDay()));
  return date.toISOString().slice(0, 10);
}

function plusDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test("an editor publishes a weekly series and cancels one occurrence, then the series", async ({ page }) => {
  test.setTimeout(90_000);
  const title = `סדרה ${Date.now()}`;
  const start = nextSunday();

  await page.goto("/events/new");
  const main = page.getByRole("main");
  await main.getByLabel("שם האירוע").fill(title);
  await main.locator('input[type="date"]').first().fill(start);
  await main.getByRole("checkbox", { name: "חוזר כל שבוע" }).check();
  await main.getByRole("checkbox", { name: "יום רביעי" }).check();
  await main.getByRole("group", { name: "ימים בשבוע" }).locator("..").locator('input[type="date"]').fill(plusDays(start, 10));
  await expect(main.getByText("4 מופעים")).toBeVisible();
  await main.getByRole("radio").first().click();
  await main.getByRole("button", { name: "י", exact: true }).click();
  await main.getByRole("button", { name: "פרסם אירוע" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });

  await page.goto(`/dashboard?week=${start}&view=weekly`);
  await page.getByText(title).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("אירוע חוזר")).toBeVisible();
  await expect(drawer.getByRole("radio", { name: "רק המופע הזה" })).toBeChecked();
  page.once("dialog", (dialog) => dialog.accept());
  await drawer.getByRole("button", { name: "בטל אירוע" }).click();
  await expect(page.getByText(title)).toHaveCount(2);

  await page.getByText(title).nth(1).click();
  await drawer.getByRole("radio", { name: "כל המופעים הקרובים בסדרה" }).check();
  page.once("dialog", (dialog) => dialog.accept());
  await drawer.getByRole("button", { name: "בטל אירוע" }).click();
  await expect(page.getByText(title)).toHaveCount(1);
});
