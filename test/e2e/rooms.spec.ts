import { test, expect, type Page, type Response } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Rooms (E2E) against the demo seed: the viewer holds "מורה" (rooms.book), grade10 holds no label.
 * Needs ADMIN_E2E=1 (auth states from global.setup.ts). The booking is canceled at the end.
 */
test.skip(process.env.ADMIN_E2E !== "1", "ADMIN_E2E=1 required");
test.describe.configure({ mode: "serial" });

const ROOM = "ספרייה";

/** The next Sunday (8 periods in the demo week) as YYYY-MM-DD, never today. */
function nextSunday(): string {
  const now = new Date();
  const ahead = 7 - now.getUTCDay();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ahead)).toISOString().slice(0, 10);
}

/** A dev server compiles the route on its first call, which can outlast the 5 s an assertion waits. */
const answered = (page: Page, method: string): Promise<Response> =>
  page.waitForResponse((res) => res.request().method() === method && res.url().includes("/api/v1/rooms/bookings"));

test("a teacher filters free rooms, books two periods in the panel, sees them and cancels", async ({ browser }) => {
  const viewer = await browser.newContext({ storageState: "test/e2e/.auth/viewer.json" });
  const page = await viewer.newPage();
  const date = nextSunday();

  await page.goto(`/rooms?date=${date}`);
  // Filters apply in the browser: the URL follows, the page never reloads.
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
  await page.getByRole("button", { name: "שיעור 3", exact: true }).click();
  await page.getByRole("radio", { name: "פנויים" }).check();
  await expect(page).toHaveURL(/periods=3/);
  await expect(page).toHaveURL(/free=1/);
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
  await expect(page.locator("input[type=date]:visible")).toHaveValue(date);

  await page.getByRole("button", { name: new RegExp(`^${ROOM}, שיעור 3: פנוי`) }).first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: ROOM })).toBeVisible();
  await expect(panel.getByRole("checkbox", { name: /שיעור 3/ })).toBeChecked();
  await panel.getByRole("checkbox", { name: /שיעור 4/ }).check();
  const booked = answered(page, "POST");
  await panel.getByRole("button", { name: "הזמנה" }).click();
  expect((await booked).status()).toBe(201);
  // The panel closes and the board says what was booked.
  await expect(panel).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "ההזמנה נשמרה." })).toBeFocused();

  await page.getByRole("radio", { name: "שהזמנתי" }).check();
  await expect(page.getByRole("table")).toContainText("שלי");

  // Periods 3 and 4 are one booking group: one cancel frees both.
  await page.getByRole("button", { name: `${ROOM}: כל השיעורים ביום הזה` }).first().click();
  await panel.getByRole("button", { name: /ביטול ההזמנה שלי/ }).click();
  const canceled = answered(page, "DELETE");
  await panel.getByRole("button", { name: "כן, לבטל" }).click();
  expect((await canceled).ok()).toBe(true);
  await expect(panel.getByRole("status").filter({ hasText: "ההזמנה בוטלה." })).toBeVisible();
  await expect(panel.getByRole("button", { name: /ביטול ההזמנה שלי/ })).toHaveCount(0);
  await viewer.close();
});

test("the date field follows the week strip and Back returns to the previous day", async ({ browser }) => {
  const viewer = await browser.newContext({ storageState: "test/e2e/.auth/viewer.json" });
  const page = await viewer.newPage();
  const date = nextSunday();
  await page.goto(`/rooms?date=${date}`);
  await page.getByRole("button", { name: "השבוע הבא" }).click();
  await expect(page).toHaveURL(/date=/);
  const moved = await page.locator("input[type=date]:visible").inputValue();
  expect(moved).not.toBe(date);
  await expect(page.getByRole("heading", { level: 2 }).first()).not.toHaveText("");
  await page.goBack();
  await expect(page.locator("input[type=date]:visible")).toHaveValue(date);
  await viewer.close();
});

test("staff without a room label get the not-found page and 403 from the API", async ({ browser }) => {
  const editor = await browser.newContext({ storageState: "test/e2e/.auth/editor.json" });
  const page = await editor.newPage();
  await page.goto("/rooms");
  await expect(page.getByText("הדף לא נמצא")).toBeVisible();
  expect((await editor.request.get("/api/v1/rooms")).status()).toBe(403);
  await editor.close();
});

test("a11y: no serious/critical issues on /rooms", async ({ browser }) => {
  const viewer = await browser.newContext({ storageState: "test/e2e/.auth/viewer.json" });
  const page = await viewer.newPage();
  await page.goto(`/rooms?date=${nextSunday()}`);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
  await viewer.close();
});

test("on a phone the rooms start on the first screen and the filters open from one button", async ({ browser }) => {
  const viewer = await browser.newContext({
    storageState: "test/e2e/.auth/viewer.json", viewport: { width: 375, height: 812 },
  });
  const page = await viewer.newPage();
  await page.goto(`/rooms?date=${nextSunday()}`);
  await expect(page.getByRole("searchbox")).toBeHidden();
  await expect(page.getByRole("button", { name: /^מעבדת מדעים, שיעור 3/ }).first()).toBeInViewport();
  await page.getByRole("button", { name: "סינון" }).click();
  await page.getByRole("button", { name: "שיעור 3", exact: true }).click();
  await expect(page).toHaveURL(/periods=3/);
  await page.getByRole("button", { name: "סינון, 1 פעילים" }).click();
  await expect(page.getByRole("searchbox")).toBeHidden();
  await viewer.close();
});
