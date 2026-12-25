import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { DEMO_SCHOOL_ACCESS_TOKEN } from "../../db/demo-school";

/**
 * The link an AI agent gives a teacher (lib/mcp/prepare-event.ts): opened signed out, it leads
 * through login to the filled form, and one click publishes. The draft is inserted directly,
 * the way saveAgentDraft leaves it. Needs ADMIN_E2E=1 and DATABASE_URL (see global.setup.ts).
 */
const skip = process.env.ADMIN_E2E !== "1" || !process.env.DATABASE_URL;
test.skip(skip, "ADMIN_E2E=1 and DATABASE_URL required");

const EDITOR = { email: "grade10@demo-school.test", password: "ChangeMe123!", grade: 10 };
const draftId = randomUUID();
const title = `טיול סוכן ${draftId.slice(0, 8)}`;

async function query(text: string, values: unknown[]) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    return await pool.query(text, values);
  } finally {
    await pool.end();
  }
}

test.beforeAll(async () => {
  await query(
    `WITH teacher AS (SELECT id, school_id FROM staff_users WHERE email = $2),
     draft AS (
       INSERT INTO events (id, school_id, event_type_id, title, location, start_at, end_at, status, created_by)
       SELECT $1, t.school_id, e.id, $3, 'רכזת הטיולים', date_trunc('day', now()) + interval '9 hours',
              date_trunc('day', now()) + interval '11 hours', 'draft', t.id
       FROM teacher t JOIN event_types e ON e.school_id = t.school_id AND e.key = 'trip'
       RETURNING id, school_id)
     INSERT INTO event_grades (event_id, grade, school_id) SELECT id, $4, school_id FROM draft`,
    [draftId, EDITOR.email, title, EDITOR.grade],
  );
});

test.afterAll(async () => {
  await query("DELETE FROM events WHERE id = $1", [draftId]);
});

test("a signed-out teacher opens the agent's link, logs in and publishes with one click", async ({ page }) => {
  await page.goto(`/events/new?resumeId=${draftId}`);
  await expect(page).toHaveURL(/\/auth\/login\?/);

  await page.locator("#signin-email").fill(EDITOR.email);
  await page.locator("#signin-password").fill(EDITOR.password);
  await page.locator("#signin-password").press("Enter");

  await expect(page).toHaveURL(new RegExp(`/events/new\\?resumeId=${draftId}`), { timeout: 20_000 });
  await expect(page.locator(`input[value="${title}"]`)).toBeVisible();
  // Set by the agent, so the teacher must see it without opening anything.
  await expect(page.locator('input[value="רכזת הטיולים"]')).toBeVisible();

  await page.getByRole("button", { name: /פרס(ם|מו)/ }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });

  await page.goto(`/schedule?school=${DEMO_SCHOOL_ACCESS_TOKEN}`);
  await expect(page.getByText(title).first()).toBeVisible();
});
