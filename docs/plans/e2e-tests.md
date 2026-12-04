# Plan: Playwright end-to-end tests in CI (#43, US-01, US-02, US-06)

## Context

The course asks for at least one Playwright end-to-end test and a Playwright stage in GitHub Actions. Issue #43 asks for a test of the core flow: capture a task in a sentence, answer the deadline question, get a proposed time block and accept it, on every pull request.

The core flow needs the real stack: Neon Auth for sign-up, the Neon database branch of the pull request, and Gemini for capture and replies. Neon Auth is a managed service, so the app cannot sign anyone in when it runs inside the CI runner. The tests therefore run against the pull request's Vercel preview deploy, which already has its own database branch and Auth (CLAUDE.md tech stack).

Preview deploys are behind Vercel Deployment Protection. Vercel's "Protection Bypass for Automation" gives a secret that automated tests send as the `x-vercel-protection-bypass` header; it is created by the Vercel project owner (Jingyi) and stored as the GitHub secret `VERCEL_AUTOMATION_BYPASS_SECRET`. It is never written in the repository.

Not a TDD feature; the tests are the deliverable.

## Acceptance criteria

- **E1 Core flow.** One test signs up a fresh account (`e2e+<random>@example.com`, random password, never logged), sends "Finish the CS6983 project report, due next Friday at 5 pm", sees the task saved, answers the follow-up questions through the suggested answer buttons until a proposed time block appears, accepts it, and sees it on `/today` or `/week`.
- **E2 Account isolation.** A second fresh account sees none of the first account's task on `/goals` (E13 in `docs/acceptance/scenarios.md`).
- **E3 Signed-out redirect.** A signed-out visit to `/today` lands on `/sign-in`. This test needs no model and no account, so it also guards the setup itself.
- **E4 CI stage.** The `e2e` job in `ci.yml` builds the app and runs E3 on every pull request and push to `main`, on a local production build: the signed-out redirect only checks for a session cookie, so Neon Auth gets a placeholder URL that is never called and a cookie secret generated for the run. E1 and E2 need a real account, so a second job runs them against the preview deploy once Vercel reports it ready (`deployment_status` event) and the bypass secret exists. Traces and screenshots are uploaded as an artifact only when a test fails.

## Phases

1. **This pull request:** Playwright setup, E3, and the `e2e` CI job. Meets the course's "at least one Playwright test" and the Playwright CI stage.
2. **After the bypass secret exists:** E1, E2 and the preview job.
- **E5 Model answers vary.** Gemini words replies differently each run, so tests assert on saved state shown in the UI (task title, "Proposed", "Accepted"), not on reply text, and pick answer buttons by role. A run that fails only because the free-tier model is unavailable is reported as such, not silently retried forever (one retry in CI).

## Design

- Dev dependency `@playwright/test` (the Playwright row in the CLAUDE.md tech stack moves from "Planned for P3" to "In repo"). Chromium only.
- `playwright.config.ts`: `testDir: e2e`, `baseURL` from `E2E_BASE_URL`, otherwise it starts `npm start` on port 3100 (3000 is often taken on a developer's machine), `extraHTTPHeaders` with the bypass header when `VERCEL_AUTOMATION_BYPASS_SECRET` is set, `retries: 1` in CI, trace on first retry.
- `e2e/core-flow.spec.ts` (E1), `e2e/isolation.spec.ts` (E2), `e2e/redirect.spec.ts` (E3); shared sign-up helper in `e2e/helpers.ts`.
- `.github/workflows/e2e.yml`: on `deployment_status` with state `success` and environment `Preview`, installs Chromium and runs `npx playwright test`.
- Vitest ignores `e2e/`; `npm run test:e2e` runs Playwright locally against a URL.
- Test accounts pile up in each preview's Auth branch, which is deleted when the pull request closes (`neon-branch-cleanup.yml`). Production is never used by CI.

## Open questions for the human

1. Jingyi creates the bypass secret in Vercel and adds it to GitHub as `VERCEL_AUTOMATION_BYPASS_SECRET`. Until then E3 and the workflow can be merged, and E1 and E2 run locally against production only with explicit approval.
2. The core flow spends Gemini free-tier requests on every pull request. Acceptable, or run E1 only on pull requests labeled `e2e` and on pushes to `main`?

## Verification

`npm run lint`, `npm run typecheck`, `npm test`; `npx playwright test` against a preview once the secret exists; the first green E2E job linked in the PR.
