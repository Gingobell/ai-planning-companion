import { defineConfig, devices } from "@playwright/test";

// End-to-end tests (#43, plan docs/plans/e2e-tests.md). With E2E_BASE_URL they run against a deployed app (a
// preview, with the Vercel bypass secret); without it they start the production build locally, which is enough
// for the tests that need no account.

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    ...(bypass ? { extraHTTPHeaders: { "x-vercel-protection-bypass": bypass } } : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: "npm start -- -p 3100",
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
});
