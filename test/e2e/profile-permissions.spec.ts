import { test, expect, type APIRequestContext, type Browser } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";

/**
 * Profile permissions (E2E): the admin makes an admin-assigned category whose option
 * grants room booking, assigns it to the viewer, and the viewer sees it read-only on
 * /profile; saving their profile keeps it.
 *
 * Needs ADMIN_E2E=1 and DATABASE_URL (see profile-categories.spec.ts). The category is
 * archived again at the end so other specs sharing the school are not sent to /profile.
 */
const skip = process.env.ADMIN_E2E !== "1" || !process.env.DATABASE_URL;
const CATEGORY = "תפקיד e2e";
const VIEWER_EMAIL = "viewer@demo-school.test";
const BASE = "/api/v1/admin/categories";

test.describe.configure({ mode: "serial" });
test.skip(skip, "ADMIN_E2E=1 and DATABASE_URL required");

interface Category {
  id: string;
  name: string;
  options: { id: string; label: string }[];
}

async function adminContext(browser: Browser) {
  return browser.newContext({ storageState: "test/e2e/.auth/admin.json" });
}

async function testCategories(request: APIRequestContext): Promise<Category[]> {
  const res = await request.get(BASE);
  if (!res.ok()) return [];
  const { categories } = (await res.json()) as { categories: Category[] };
  return categories.filter((c) => c.name === CATEGORY);
}

async function archiveTestCategories(request: APIRequestContext): Promise<void> {
  for (const category of await testCategories(request)) {
    // The viewer may hold its booking label, so the archive needs the admin's confirmation.
    await request.delete(`${BASE}/${category.id}?confirmRoomAccessLoss=true`);
  }
}

async function viewerId(): Promise<string> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const { rows } = await pool.query<{ id: string }>("SELECT id FROM staff_users WHERE email = $1", [
      VIEWER_EMAIL,
    ]);
    return rows[0].id;
  } finally {
    await pool.end();
  }
}

test.beforeAll(async ({ browser }) => {
  if (skip) return;
  const admin = await adminContext(browser);
  await archiveTestCategories(admin.request);
  await admin.close();
});

test.afterAll(async ({ browser }) => {
  if (skip) return;
  const admin = await adminContext(browser);
  await archiveTestCategories(admin.request);
  await admin.close();
});

test("admin creates an admin-assigned category whose option books rooms", async ({ browser }) => {
  const admin = await adminContext(browser);
  const page = await admin.newPage();
  await page.goto("/admin/staff?tab=categories");

  await page.getByRole("button", { name: "הוספת קטגוריה" }).click();
  const form = page.getByRole("form", { name: "הוספת קטגוריה" });
  await form.getByLabel("שם הקטגוריה").fill(CATEGORY);
  await form.getByLabel("שיוך על ידי מנהל/ת בלבד").check();
  await form.getByRole("button", { name: "הוספת אפשרות" }).click();
  await form.getByRole("textbox", { name: "אפשרות 1" }).fill("מורה");
  await form.getByRole("group", { name: "הרשאות של מורה" }).getByLabel("הזמנת חדרים").check();
  await form.getByRole("button", { name: "שמירה" }).click();

  const list = page.getByRole("list", { name: "רשימת קטגוריות" });
  await expect(list).toContainText(CATEGORY);
  await expect(list).toContainText("מנהל/ת בלבד");
  await admin.close();
});

test("the viewer sees the assigned label read-only, and a self save keeps it", async ({ browser }) => {
  const admin = await adminContext(browser);
  const [category] = await testCategories(admin.request);
  const teacher = category.options[0].id;
  const assigned = await admin.request.put(`/api/v1/admin/staff/${await viewerId()}/labels`, {
    data: { optionIds: [teacher] },
  });
  expect(assigned.status()).toBe(204);
  await admin.close();

  const viewer = await browser.newContext({ storageState: "test/e2e/.auth/viewer.json" });
  const page = await viewer.newPage();
  await page.goto("/profile");
  const group = page.getByRole("group", { name: new RegExp(CATEGORY) });
  await expect(group.getByRole("listitem")).toContainText("מורה");
  await expect(group.getByRole("img", { name: "משויך על ידי ההנהלה" })).toBeVisible();
  await expect(page.getByRole("list", { name: "מה אפשר לעשות" })).toContainText("לוח אירועים · צפייה");

  const refused = await viewer.request.put("/api/v1/profile", { data: { optionIds: [teacher] } });
  expect(refused.status()).toBe(400);
  expect(await refused.json()).toEqual({ error: "admin_assigned" });

  const saved = await viewer.request.put("/api/v1/profile", { data: { optionIds: [] } });
  expect(saved.status()).toBe(204);
  await page.goto("/profile");
  await expect(page.getByRole("group", { name: new RegExp(CATEGORY) }).getByRole("listitem")).toContainText("מורה");
  await viewer.close();
});

test("on a phone, the admin assigns the label to several people with the keyboard", async ({ browser }) => {
  const admin = await browser.newContext({
    storageState: "test/e2e/.auth/admin.json",
    viewport: { width: 375, height: 812 },
  });
  const page = await admin.newPage();
  await page.goto("/admin/staff");
  const search = page.getByRole("textbox", { name: /חיפוש לפי שם/ });
  const bar = page.getByRole("region", { name: "שיוך תיוג לכמה אנשים" });
  const rows = page.getByRole("list", { name: "רשימת אנשי הצוות" }).getByRole("checkbox");

  await search.fill("admin@demo-school.test");
  await expect(rows).toHaveCount(1);
  await rows.first().press("Space");
  await search.fill(VIEWER_EMAIL);
  await expect(rows).toHaveCount(1);
  // Whoever the search hides stays selected, by name.
  await expect(bar.getByRole("button", { name: /^הסרת / })).toBeVisible();
  await page.getByRole("checkbox", { name: "בחירת כל המוצגים" }).press("Space");
  await expect(bar).toContainText("נבחרו 2");
  await expect(bar).toBeInViewport({ ratio: 1 });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

  await bar.getByRole("combobox").selectOption({ label: "מורה" });
  await bar.getByRole("button", { name: "שיוך", exact: true }).press("Enter");
  await expect(bar.getByRole("status")).toBeFocused();
  await expect(bar.getByRole("status")).toHaveText("התיוג שויך ל־2 אנשים");
  await admin.close();
});
