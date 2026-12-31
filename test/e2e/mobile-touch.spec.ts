import { test, expect, devices } from "@playwright/test";
import { DEMO_SCHOOL_ACCESS_TOKEN } from "../../db/demo-school";

test.skip(
  !process.env.DATABASE_URL && !process.env.PLAYWRIGHT_BASE_URL,
  "DATABASE_URL or a deployment required",
);

test.use({ ...devices["Pixel 7"] });

test("MOBILE: sign-in fields do not trigger zoom, and buttons react as buttons", async ({ page }) => {
  await page.goto("/auth/login");

  const email = page.locator('input[type="email"]');
  await expect(email).toBeVisible();
  // iOS zooms into any field with text under 16px.
  const size = await email.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(16);

  const submit = page.locator('button[type="submit"]').first();
  await expect(submit).toHaveCSS("touch-action", "manipulation");
  await expect(submit).toHaveCSS("user-select", "none");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#ffffff");
});

test("MOBILE: a pressed day responds, and the calendar stays still behind the open day", async ({ page }) => {
  await page.goto(`/schedule?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);
  const day = page.locator(".calendar-day > button").first();
  const dialog = page.getByRole("dialog");

  await expect(async () => {
    await day.click({ position: { x: 5, y: 5 } });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.locator("body")).toHaveCSS("overflow-y", "hidden");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");

  await day.hover({ position: { x: 5, y: 5 } });
  await page.mouse.down();
  await expect(day).not.toHaveCSS("box-shadow", "none");
  await page.mouse.up();
});

for (const width of [320, 360, 390]) {
  test(`MOBILE: the calendar page fits a ${width}px screen without sliding sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`/schedule?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);
    await expect(page.locator(".calendar-day").first()).toBeVisible({ timeout: 20_000 });

    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await expect.poll(overflow).toBe(0);

    // The grade row scrolls instead of squashing its buttons, which would hide their colour dots.
    const dots = page.locator('button[aria-label^="סמן שכבה"] > span[aria-hidden="true"]');
    const widths = await dots.evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetWidth));
    expect(widths.length).toBeGreaterThan(1);
    expect(Math.min(...widths)).toBe(10);
  });
}
