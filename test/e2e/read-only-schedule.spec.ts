import { test, expect } from "@playwright/test";
import { DEMO_SCHOOL_ACCESS_TOKEN, DEMO_SCHOOL_PATH } from "../../db/demo-school";

/**
 * Guest views: the demo school's link (/auth/login?school=<token>) → guest
 * button → /schedule?school=<token>, and the bare /<token> link, both render the
 * staff calendar read-only. No DB write needed — uses the demo seed's fixed token.
 */
test.skip(
  !process.env.DATABASE_URL,
  "DATABASE_URL required — skipping DB-dependent e2e",
);

test("READONLY: login screen links to the read-only staff calendar", async ({ page }) => {
  await page.goto(`/auth/login?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);

  const guest = page.getByRole("link", { name: "המשך כאורח (צפייה בלוח)" });
  await expect(guest).toHaveAttribute("href", `/schedule?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);
  await guest.click();

  const weeklyToggle = page.getByRole("button", { name: "תצוגה שבועית" });
  await expect(weeklyToggle).toBeVisible();
  await expect(page.getByRole("button", { name: "תצוגה חודשית" })).toHaveAttribute("aria-pressed", "true");
  // Read-only: no way to create events, and none of the old guest-only tabs.
  await expect(page.getByRole("button", { name: "אירוע חדש" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "סדר יום" })).toHaveCount(0);

  // Grade focus works for guests (waits out hydration).
  await expect(async () => {
    const ten = page.getByRole("button", { name: "סמן שכבה י" });
    await ten.click();
    await expect(ten).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  await weeklyToggle.click();
  await expect(weeklyToggle).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("link", { name: "התחברות" }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
});

test("READONLY: the bare school link shows the same calendar", async ({ page }) => {
  await page.goto(DEMO_SCHOOL_PATH);
  await expect(page.getByRole("button", { name: "תצוגה חודשית" })).toBeVisible();
  await expect(page.getByRole("button", { name: "גאנט" })).toHaveCount(0);
});
