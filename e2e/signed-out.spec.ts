import { expect, test } from "@playwright/test";

// E3: signed-out visitors reach only the sign-in and sign-up pages (PRD Section 7, issue #7). Needs no account and
// no model, so it runs on every pull request against a local production build.

test.describe("signed out", () => {
  for (const path of ["/", "/today", "/week", "/goals", "/preferences"]) {
    test(`${path} redirects to sign in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in/);
    });
  }

  test("the sign-in page has labeled fields and a link to sign up", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /sign up|create/i })).toBeVisible();
  });
});
