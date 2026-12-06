import { expect, test } from "@playwright/test";
import { navItems } from "../src/components/app-shell/nav-items";

// E3: signed-out visitors reach only the sign-in and sign-up pages (PRD Section 7, issue #7). Needs no account and
// no model, so it runs on every pull request against a local production build. The pages come from the sidebar
// list, so a new page is covered without changing this file.

test.describe("signed out", () => {
  for (const { href } of navItems) {
    test(`${href} redirects to sign in`, async ({ page }) => {
      await page.goto(href);
      await expect.poll(() => new URL(page.url()).pathname).toBe("/sign-in");
    });
  }

  test("the sign-in page has labeled fields and a link to sign up", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /sign up|create/i })).toBeVisible();
  });
});
