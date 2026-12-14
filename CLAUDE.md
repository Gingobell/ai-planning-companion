# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project context

AI Planning Companion is a conversational planning assistant built by Jingyi Fu and Sihui Lyu for CS6983 Project 3. Users capture goals and tasks in a sentence; the assistant clarifies missing deadlines, proposes specific time blocks, checks in at agreed times and learns preferences the user confirms. The product requirements are imported below and are the source of truth for behavior.

@docs/product/PRD.md

## Rule files

Every project rule lives in one file. Before changing an area, read its rule file; when a rule changes, edit that file in the same commit instead of restating the rule elsewhere.

| Area | Rule file | Read before |
| --- | --- | --- |
| Product behavior, user stories, edge cases | [docs/product/PRD.md](docs/product/PRD.md) | Any feature work, frontend or backend |
| UI style, tokens, spacing, controls, adaptive layout | [DESIGN.md](DESIGN.md) | Any frontend or styling change |
| Test-driven development protocol | [docs/engineering/tdd-workflow.md](docs/engineering/tdd-workflow.md) | Writing or changing any code |
| Definition of Done, including security acceptance criteria | [docs/engineering/definition-of-done.md](docs/engineering/definition-of-done.md) | Opening a pull request and marking an issue done |
| Architecture, stack, coding conventions, security | this file (CLAUDE.md) | Any code change |
| Project 3 course requirements, status and evidence | [docs/plans/p3-requirements.md](docs/plans/p3-requirements.md) | Planning work, choosing what to build next, and finishing any item it lists |
| Project 3 work split and ownership | [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md) | Starting work in any area, and before changing code in an area another partner owns |
| Project 3 sprint dates, goals and records | [docs/plans/p3-sprints.md](docs/plans/p3-sprints.md) | Planning a sprint, choosing what to work on, and writing standups or retrospectives |
| Feature plans | `docs/plans/<feature>.md` | Implementing that feature |
| Evidence of red, green and session commands | `docs/evidence/` | Recording TDD steps and context commands |

### Keeping rule files current

These files change as the project grows. A rule changes only after a human confirms it, and once confirmed it is written down without being asked.

- **Confirmed means** a human accepted a proposal, asked for a change and approved the result, or merged a PR. Rejected options and unreviewed experiments are not written into rule files.
- **Update in the same commit.** When a confirmed decision adds or replaces a rule (a new dependency or tool, a changed architecture choice, a new convention, a revised user story or edge case, a changed TDD step, a new design rule), the agent edits the matching rule file from the table above in the same commit as the code. For example, choosing a database provider updates the tech stack table here; changing a user story updates the PRD.
- **One home per rule.** Edit the rule where it lives and link to it from elsewhere. Do not copy a rule into a second file.
- **Raise conflicts first.** If a request contradicts an existing rule, point out the conflict and ask which one wins before editing code or rules.
- **Show the rule diff.** Before every commit, show the rule file changes next to the code changes and say in the commit message which rule changed.
- **Keep the record.** `DESIGN.md` keeps a changelog section with date, change and reason. Other rule files rely on git history and the commit message.

Current phase: HW4 is complete. The repository contains a Next.js skeleton with Vitest and the first domain feature, time block recommendation (US-02, US-06), built with TDD. Sprint 1 has added the app shell with the DESIGN.md tokens, the PostgreSQL data layer (#6), sign-in and account isolation (#7), CI checks, the progress rules (#30), the Gemini adapter (#9), capture from one sentence in chat (#10), the deadline question (#11), the first proposed time block with its effort and working-hours questions (#13), explanations and a shorter session when work does not fit before a deadline (#14), the preferences page (#38), direct editing with undo as server actions (#16) that the Today, Week and Goals pages call, and preferences learned in chat and used in later plans (#20, #21), and the Mac companion's shortcut and chat window (#39). Sprint 2 adds running reminders and check-ins in the open app, with each check-in posted to the chat (#23), and steps the assistant proposes for a goal in chat, with its own estimates (#18), help when the user feels stuck on a task (#19), and editing the plan in chat (#17). Mac notifications are not built yet.

## Commands

- `npm run dev` starts the Next.js dev server at http://localhost:3000 (Turbopack).
- `npm run build` creates a production build; `npm start` serves it.
- `npm run lint` runs ESLint 9 (flat config in `eslint.config.mjs`, extending `eslint-config-next` core-web-vitals and typescript).
- `npm run typecheck` runs `next typegen` (generates route types such as `LayoutProps`) and then `tsc --noEmit`.
- `npm test` runs Vitest once; `npm run test:watch` runs it in watch mode; `npm run test:coverage` adds a V8 coverage report. `npm run test:e2e` runs the Playwright tests in `e2e/` against a local production build on port 3100 (run `npm run build` first), or against `E2E_BASE_URL`. The proxy reads the auth settings on every request, so a local run needs `DATABASE_NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` set; placeholders work for the signed-out tests, as in CI.
- `npm run format:check` runs Prettier (`.prettierrc.json`, print width 120); `npm run format` rewrites files. Markdown is excluded in `.prettierignore`.
- The Mac companion has its own commands in `desktop/` (`npm install`, `npm start`, `npm run typecheck`, `npm test`); see `desktop/README.md`. The root typecheck, lint and Vitest do not include it.
- CI (`.github/workflows/ci.yml`) runs lint, format check, typecheck and tests with coverage on every pull request and push to `main`, a Playwright job (`e2e`) on a local production build, plus a security job with Gitleaks on the full history and `npm audit --audit-level=high`.
- `.github/workflows/ai-review.yml` posts one AI review per pull request when it opens or leaves draft (#26): `.github/scripts/ai-review.sh` sends the pull request's text and diff to `claude -p` with no tools, in an empty folder, with the C.L.E.A.R. points from "Code review" below, and posts the answer as a comment. It needs one of two secrets: `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`, on a Claude subscription) or `ANTHROPIC_API_KEY` (pay per use), which wins when both are set. For a fresh review after larger changes, add the label `ai-review` to the pull request.
- `.github/workflows/deploy.yml` holds the deploy stages (#27). On a pull request, `.github/scripts/wait-for-preview.sh` waits for Vercel's preview of the head commit and checks that `/sign-in` loads. After every CI job passed on a push to `main`, it deploys that commit to production with the Vercel CLI; `vercel.json` turns off Vercel's own deploy of `main`, so a failing check blocks production. It needs the secret `VERCEL_TOKEN` and the repository variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. A new CI job (such as Playwright) gates production without changing this file. Both script tests run with `bash .github/scripts/<name>.test.sh`.
- `.github/workflows/neon-branch-cleanup.yml` deletes a pull request's Neon preview branch (`preview/<git branch>`) when the pull request is merged or closed, so the Free plan's 10-branch limit is not reached. It needs the repository variable `NEON_PROJECT_ID` and the secret `NEON_API_KEY` (a project-scoped Neon API key).
- Single test file: `npx vitest run path/to/file.test.ts`. Single test by name: `npx vitest run -t "test name"`.
- `npm run db:generate` writes a SQL migration into `drizzle/` after a change to `src/data/postgres/schema.ts`; commit it with the schema change. `npm run db:migrate` applies migrations to the database in `DATABASE_URL_UNPOOLED`. Vercel runs `vercel-build`, which migrates before `next build`, so production and every preview branch are migrated on deploy. Tests need no database.

## Hooks

Configured in `.claude/settings.json`; scripts live in `.claude/hooks/`.

- **PostToolUse, `post-edit.sh`:** after Claude edits or writes a `.ts` or `.tsx` file under `src/`, ESLint runs on that file and any error is sent back to Claude to fix. Editing a `.tsx` or `.css` file under `src/` also reminds Claude to follow `DESIGN.md`.
- **PreToolUse, `pre-push-sync.sh`:** before Claude runs `git push`, it fetches and lists main's new commits, the other partner's open PRs, the files they share with the commit being pushed and any merge conflicts, always against `origin/main`. The pushed commit is the source of the command's refspec (`x`, `x:feat/y` or `HEAD:feat/y`), else `HEAD`, read in the session's own directory, so a worktree session checks its worktree and not the main checkout. The pause message names the source and the destination branch. If there is anything, the push is paused once so Claude explains it and agrees on an order with the human; pushing again to the same destination with the same findings passes, even after new commits on the branch. Steps are in the `clear-review` skill. `sh .claude/hooks/pre-push-sync.test.sh` checks the hook against throwaway repositories. In a worktree session `$CLAUDE_PROJECT_DIR` is the main checkout, so the hook scripts that run are the main checkout's copies: update main there after a hook change.
- **Stop, `stop-tests.sh`:** before Claude ends a turn with uncommitted changes in `src/`, `npm test` and `npm run typecheck` run. A failure blocks the stop once so Claude fixes it. A TDD red step (test files changed, the type check passes and only tests fail, even with a stub file alongside) is reported but not blocked, and a second failure in a row is handed to the human instead of looping.

## Next.js version warning

This project uses Next.js 16.4.6 and React 19.3, which have breaking changes compared with older Next.js versions. Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (`01-app`, `03-architecture`, etc.) and heed deprecation notices. The block in `AGENTS.md` is generated and re-added by `next dev`; do not remove it.

## Tech stack

| Layer | Choice | Status |
| --- | --- | --- |
| Web app | Next.js 16 App Router, React 19, TypeScript strict | In repo |
| Styling | Tailwind CSS v4 via Turbopack loader | In repo |
| Dates and timezones | `temporal-polyfill` (Temporal API) | In repo |
| Unit and integration tests | Vitest 4 | In repo |
| Test coverage | Vitest coverage with `@vitest/coverage-v8`, 70% target | In repo, reported in CI |
| E2E tests | Playwright (`@playwright/test`, Chromium) in `e2e/`, config in `playwright.config.ts` | In repo; signed-out tests run in CI, tests that need an account run against the public preview next (see `docs/plans/e2e-tests.md`) |
| Formatting | Prettier, checked in CI with ESLint | In repo |
| Secret scanning | Gitleaks as a pre-commit hook (`.githooks/pre-commit`, setup in README) and on the full history in CI | In repo |
| Database | PostgreSQL on Neon (Free plan), added through the Vercel Marketplace integration, in the Washington, D.C. region (Vercel `iad1`, Neon `aws-us-east-1`). Each preview deploy gets its own database branch. The connection string is `DATABASE_URL` | In repo |
| ORM and migrations | Drizzle ORM with drizzle-kit migrations; PGlite for database tests without a server | In repo |
| Authentication | Neon Auth (managed Better Auth; users stored in the `neon_auth` schema of the same database) | In repo; the app reads `DATABASE_NEON_AUTH_BASE_URL`, which the Neon integration sets per deployment, so each preview uses the Auth of its own database branch with its URL already trusted; only the production URL is added by hand |
| LLM (in the app) | Google Gemini API (`@google/genai`) behind the `LanguageModel` adapter in `src/llm/`; zod checks every answer. Free tier, where Google uses submitted content to improve its products; this is disclosed at sign-up and in the README. Key in `GEMINI_API_KEY`, model in `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), so a paid key can replace it without code changes | In repo |
| Mac companion | Electron thin shell in `desktop/` with its own `package.json`: global shortcut, small window loading the web chat, notifications. Runs from source with `npm start`, not packaged or signed | In repo (shortcut and window); notifications deferred until after the release, see PRD US-04 (#40) |
| Hosting and CI | Vercel Hobby, production at https://ai-planning-companion.vercel.app, deployed by GitHub Actions after CI passes on `main`; a preview deploy for every pull request from Vercel's Git integration, public (Vercel Authentication is off for previews); GitHub Actions | In repo |
| MCP for Claude Code | Playwright MCP server (`@playwright/mcp@0.0.86`) in a shared `.mcp.json`: isolated browser profile, `--allowed-origins` set to the production and preview hosts (it blocks the browser's other requests but is not a security boundary and does not affect redirects), screenshots in the git-ignored `.playwright-mcp/`. Used by the `simulated-user` sub-agent (`.claude/agents/`) for acceptance testing, which keeps itself to those hosts by its own rules; it signs up a fresh account per run and never writes credentials down. Each partner approves the project server once in Claude Code | In repo |

Why these providers: all are free, and the public app must stay reachable for grading and the showcase. Neon free compute scales to zero after 5 minutes idle and wakes on the next query in a few hundred milliseconds, but the project itself is never paused for inactivity (Supabase free projects pause after a week), and keeping authentication in the same database means one service and one set of secrets. Environment variable values live in Vercel and `.env.local`, never in the repository.

Do not add a dependency for an undecided layer without an explicit team decision recorded in this file.

## Architecture decisions

- **Domain core is framework-free.** Planning rules live in `src/domain/` as pure TypeScript functions with no imports from Next.js, React, the database or an LLM SDK. Route handlers, server actions and UI call into the domain; the domain never calls out.
- **The application validates, the assistant proposes.** LLM output is treated as a proposal. Every proposed task, deadline or time block passes the same domain validation as a direct user edit before it is saved.
- **The LLM sits behind an adapter.** The app calls the model through one small provider-neutral interface, so Gemini can be swapped without touching the domain or the UI. Development itself is done with Claude Code; Gemini is only the model the product calls at runtime.
- **Saved records are the source of truth.** Task status, deadlines and time blocks come from stored records, never from conversation history.
- **Deadlines are never invented.** A task without an external deadline or a user-agreed target date stays unscheduled, and scheduling functions return an explicit "needs deadline" result instead of guessing.
- **Results instead of exceptions for expected outcomes.** Domain functions return discriminated unions (for example `{ kind: "scheduled" } | { kind: "infeasible"; reason }`) for expected cases such as no fit before a deadline. Exceptions are reserved for programming errors.
- **Time handling.** Store instants in UTC and compute calendar logic in the user's IANA timezone. Use `Temporal` imported from `temporal-polyfill` for all date and time math in the domain; do not use `Date` arithmetic. Reason: Node 25 and TypeScript 5.9 have no native `Temporal`, and the Temporal API separates wall-clock times from instants, which keeps DST transition days correct. The polyfill can be swapped for the native global once the runtime supports it.

Current layout:

- App Router under `src/app/`. The root `layout.tsx` holds the font and `globals.css`. Signed-in pages live in the `(app)` route group, whose layout adds the app frame and sidebar; `/sign-in` and `/sign-up` live in `(auth)` outside the frame. Layout props use the generated global `LayoutProps<"/">` type. Routes `/`, `/today`, `/week`, `/goals` and `/preferences` start as placeholders that their owners replace.
- Authentication is Neon Auth through `src/server/auth/` (lazy `getAuth()`, server actions) and the API route `src/app/api/auth/[...path]`. `src/proxy.ts` redirects signed-out visitors to `/sign-in` on every page except `/sign-in` and `/sign-up`.
- The app shell (sidebar, nav items, brand mark, page placeholder) lives in `src/components/app-shell/`. Nav destinations are defined once in `nav-items.ts`.
- Domain code goes under `src/domain/<area>/`, with tests next to the code as `*.test.ts`. Areas so far: `scheduling/` (`recommend-time-block.ts`, `next-steps.ts`, `preferred-windows.ts`), `capture/` (`plan-capture.ts`, `goal-steps.ts`, `stated-commitments.ts`), `clarification/` (`deadline-questions.ts`, `effort-questions.ts`, `availability-question.ts`, `condition-question.ts`, `stated-preferences.ts`, `difficulty-question.ts`), `editing/` (`edit-block.ts`, `edit-task.ts`, `undo-edit.ts`, `chat-changes.ts`) and `schedule/` (`day-items.ts`, `lanes.ts`, `week-range.ts`, `move-block.ts`: how the Today and Week views lay out and move blocks, not planning rules; those stay in `scheduling/`).
- The Today and Week pages (`src/app/(app)/today/`, `src/app/(app)/week/`) read blocks and fixed commitments through `loadSchedule` in `src/server/schedule/load.ts` (scoped repositories only; blocks of canceled tasks are left out) and render them with `src/components/schedule/`: `DayList` for a day and narrow screens, `WeekGrid` for seven days from the `wide` breakpoint, `BlockEditor` for Move and Remove on accepted blocks and `EditStatus` for the result with Undo. `CommitmentForm` adds a fixed commitment (date, start, end, optional title; an end before the start runs past midnight) and `CommitmentEditor` removes one, through the actions in `src/server/schedule/` (`commitments.ts`, rules in `src/domain/schedule/commitment-interval.ts`); the chat saves stated ones too (#104). `?week=` is parsed as a date and falls back to the current week.
- Shared record types are defined once in `src/domain/records.ts`, and data access interfaces in `src/domain/repositories.ts`. Every repository call takes the owner's `userId`. Implementations (in-memory, PostgreSQL) live outside `src/domain/`. Changes to either file go through their owner (see [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md)).
- Model calls go through `LanguageModel` in `src/llm/language-model.ts`; `generateValidated` sends a JSON Schema derived from a zod schema and checks the answer against it. `src/llm/gemini.ts` is the Gemini implementation (lazy `getLanguageModel()`), and tests use `createFakeLanguageModel` from `src/llm/fake-language-model.ts`. Send the model only what the request needs.
- Chat lives in `src/server/chat/`: `captureMessage` saves the user's message, the goals and tasks the model finds (rules in `src/domain/capture/plan-capture.ts`), the steps it proposes for a new goal or for an active goal the user asks to break down (saved as tasks under that goal with acceptance `proposed` and only the assistant's estimate, rules in `src/domain/capture/goal-steps.ts`; they get no questions or blocks, since `nextSchedulingSteps` skips proposed tasks, and wait for the user on the Goals page), changes from answers to open questions (each answer goes to the rules of its question's topic in `src/domain/clarification/`; working hours a message states without being asked go through the same availability rules), answers to difficulty questions (when the user says they are stuck on one of their open tasks, which the model sees by number, the reply only asks what makes it hard; the explanation may bring a smaller step, saved under the task as a `proposed` task with `parentTaskId` and only the assistant's estimate, and only a blocker the user reports marks the task blocked through `applyProgressReport`, with a blocker progress report saved first; rules in `src/domain/clarification/difficulty-question.ts`), one-time fixed commitments the user states with a date and times (saved before planning, so no block is proposed over them; rules in `src/domain/capture/stated-commitments.ts`), preferences the user states (confirmed at once) and answers to condition questions (Just today saves a temporary context that expires, From now on confirms the proposed preference; preference state changes only through `src/domain/preferences/`), the next step for each task with a deadline (an effort question, a working-hours question, a proposed block, or, when the whole estimate does not fit before the deadline, the longest free stretch of at least 30 minutes as a shorter session or an explanation of the conflict, from `nextSchedulingSteps` in `src/domain/scheduling/next-steps.ts`, which tries each task's preferred time of day first: `preferredWindowsFor` reads it from saved confirmed preferences for the scope the model linked the task to when it was captured, or for every scope; the deadline is never changed and the reply lists the user's alternatives), the new questions (a condition the user describes, such as poor sleep, gets one question with a proposed preference and changes nothing until answered) and proposed blocks, and the reply, in that order; changes to the saved plan the message asks for are handled before the next steps by `src/server/chat/plan-changes.ts` (#17): the prompt lists the next 14 days of accepted blocks and the open tasks by number, `planChatChanges` in `src/domain/editing/chat-changes.ts` checks them with the direct editing rules, one explicit change is saved at once through `commitPlannedChanges` with the undo id `<message id>:edit`, and changes to several blocks or chosen by the assistant are saved as a `proposed` `PlanEdit` (`<message id>:proposal`) that `answerPlanChanges` applies (re-checked on the latest records by `confirmProposal`) or drops; a second model call words the reply in the user's language from saved facts only, with a template reply if it fails; buttons at the end of the chat (`src/components/chat/question-answers.tsx`, chosen by `chatAnswers` in `src/server/chat/chat-answers.ts`: the latest reply's questions, then up to three still open from earlier replies or days under "Still waiting for your answer", and proposed blocks) call `answerQuestion`, a failed action offers Try again with the same message id, the plan change card calls `answerPlanChanges` (Apply changes or Keep as is), Undo under a reply that changed the plan calls `undoLastEditAction`, and the block card calls `answerBlock` (Accept, which books the block only while `checkProposedBlock` finds its time still free and otherwise proposes a new one, or Another time for the next free slot after it); both pass an exact choice so no extraction call is needed; every chat action checks all its arguments with zod first (`src/server/chat/action-input.ts`); ids come from the client's message id so a retry saves nothing twice. The page is `src/app/(app)/page.tsx` with components in `src/components/chat/`.
- Direct editing lives in `src/server/editing/`: `moveBlockAction`, `removeBlockAction`, `editTaskAction` and `undoLastEditAction` in `actions.ts` check their arguments (`input.ts`, with the shared checks in `src/server/input-schemas.ts`), then `apply.ts` reads the latest records, runs the rules in `src/domain/editing/`, saves the change and a `PlanEdit` (before and after of each record) all or nothing, and replans reminders when a block changed. Each edit carries the version the page showed, so a stale page never overwrites a newer change; only the latest edit can be undone, once, and only while its records are unchanged. Refused edits come back with a sentence that explains the conflict (`explain.ts`). The Today and Week pages call the block actions and undo. Chat uses the same saving through `commitPlannedChanges`, `proposeChanges`, `confirmProposal` and `declineProposal`; undo skips a `proposed` edit, since it was never applied.
- The Goals page (`src/app/(app)/goals/`, components in `src/components/goals/`) lists active goals with their steps, tasks without a goal, then completed and canceled goals. Its actions live in `src/server/goals/`: accept or reject a proposed step, report progress (some progress, blocked, done), correct a step's state, change a goal's category (`changeGoalCategory`) and confirm a goal reached, each checked in `input.ts` and run in `apply.ts` through the rules in `src/domain/progress/`. Every action carries the version the page showed, and each report an id the page makes per click, so a retry saves once and a stale page never overwrites a newer change. Each step shows its category and deadline ("Due" for an external one, "Target date" for an agreed one, from `deadlineText`); renaming a step or changing its category calls `editTaskAction`. Only the user's own confirmation completes a goal, offered on every active goal.
- Reminders are delivered in `src/server/reminders/`: the open app (`ReminderPoller` in `src/components/reminders/`, in the `(app)` layout, so the Mac companion window runs it too) calls `deliverDueRemindersAction` once a minute, because Vercel Hobby cron runs only once a day; the action skips a user's check within 30 seconds of the last one (`throttle.ts`). `deliverDueReminders` replans, then marks each due reminder delivered at the version it read, so two tabs or a retry never deliver it twice; `dueReminders` in `src/domain/reminders/` holds them while paused and leaves late (over 15 minutes) or quiet-hours reminders without a notification. A delivered check-in is also posted to today's chat by `postDeliveredCheckIns` in `src/server/chat/check-in.ts` (worded by the model from today's block titles and times, with a template fallback; none for a check-in from an earlier day), and the user's next message that day marks it answered (`markCheckInsAnswered`, called by `captureMessage`). Reminders delivered in the last 12 hours are listed at the top of the page, also after a reload, until dismissed (remembered in the browser's local storage). Plan: `docs/plans/run-reminders.md`.
- Data access implementations live in `src/data/`. `src/data/postgres/` holds the Drizzle schema, row mappers, repositories and the client (`createDatabase`, which reads `DATABASE_URL`). `src/data/memory/` holds in-memory repositories (`createMemoryStore`) for tests and local work without a database. `src/data/repository-contract.ts` is the shared test suite every implementation runs; database tests use PGlite through `src/data/postgres/test-db.ts`. SQL migrations live in `drizzle/`.
- Import alias `@/*` maps to `./src/*` in `tsconfig.json` and in `vitest.config.mts` (`.mts` so Vite loads it as ESM).
- `next.config.ts` enables `cacheComponents` and `partialPrefetching`, and wires Tailwind CSS v4 through a Turbopack loader rule (`@tailwindcss/turbopack`) for `*.css` instead of PostCSS. `globals.css` uses `@import "tailwindcss"` and `@theme inline` tokens.

## Coding conventions

- TypeScript `strict`; no `any`, no non-null assertions without a comment explaining why.
- Named exports only. File names in kebab-case; types and interfaces in PascalCase; functions in camelCase.
- Keep domain functions pure and deterministic: pass the current time and timezone in as arguments, never read the clock inside the domain.
- Prefer small functions with descriptive names over comments. Comments explain why, not what.
- Code, comments, docs, commit messages and PR text are written in concise, natural English without em dashes.
- Commit messages follow Conventional Commits. TDD phases are marked in the subject: `test: ... (red)`, `feat: ... (green)`, `refactor: ...`.

## Testing strategy

Strict test-driven development, following the protocol imported below. Summary:

- For the TDD features listed in [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md), every acceptance criterion gets a failing test before any implementation code exists. Other code with logic still gets tests; pure layout, styling and configuration are checked without them (see the protocol).
- Unit tests cover domain rules and edge cases (boundaries, empty inputs, DST transitions). Integration tests run the server actions and the auth route over a PGlite database with the committed migrations, with only the session, Neon Auth, Next.js and Gemini replaced (`src/server/testing/integration-db.ts`). Playwright E2E tests will cover the core user flow in P3.
- Tests assert behavior through public functions, not implementation details.
- Target at least 70% coverage for the project, measured in CI once it exists.
- Model calls are replaced with test doubles in tests. A passing test with a double verifies application behavior only, never model quality.

@docs/engineering/tdd-workflow.md

## Security (OWASP Top 10 awareness)

- **Broken access control:** every read and write checks account ownership on the server; assistant actions go through the same checks. Pages, route handlers, server actions and assistant actions get personal data only through `getCurrentUser()` in `src/server/session.ts`, whose repositories are bound to the session's user (`scopeToUser`) and take no `userId`. Never read a user id from the request body or URL.
- **Injection:** use parameterized queries; validate and schema-check all LLM output and user input before it reaches the domain or the database.
- **Cryptographic failures and secrets:** never commit secrets or `.env` files; use `.env.example` with placeholder names only.
- **Security misconfiguration and vulnerable components:** keep `npm audit` clean; do not add dependencies without a reason.
- **Logging:** never log private conversation content or tokens.

## Code review (C.L.E.A.R.)

Every pull request is reviewed by the other partner or a reviewer agent, with one comment point for each letter of the course's C.L.E.A.R. framework (Week 11, "Claude Code Extensibility"):

- **Context:** does the code fit the project's architecture and conventions?
- **Logic:** is the business logic correct, and are edge cases handled?
- **Evidence:** are there tests, and do they verify the behavior?
- **Architecture:** does it follow established patterns, and does it add dependencies?
- **Risk:** are there security, performance or data exposure concerns?

## Do's and don'ts

Do:

- Read the PRD section for the story you are working on before planning.
- Read `DESIGN.md` before any frontend change. Use only its tokens and control sizes. When a human confirms a design change, update `DESIGN.md` and its changelog in the same commit without being asked (see "How this file evolves" in `DESIGN.md`).
- Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run format:check` before proposing a commit.
- Show the exact file list and commit message to a human before every commit and push.
- Keep each commit to one TDD phase or one setup change.

Don't:

- Write implementation code before a failing test for that behavior is committed.
- Use unrelated failures (missing imports, syntax errors, uninstalled packages) as a "red" step.
- Infer task completion from silence or elapsed time, or turn a temporary condition into a permanent preference, in code or in tests.
- Rewrite or squash git history that shows the red-green-refactor sequence.
- Commit personal settings, credentials or local machine paths. `.claude/settings.local.json` is gitignored for personal Claude Code settings.

## Context management

- **Start of a session:** this file, the imported PRD and TDD protocol, `git log --oneline` and `docs/evidence/` are enough to recover context. Read them instead of relying on earlier chat.
- **`/clear`:** use between unrelated tasks, for example after finishing a feature and before starting setup work, so stale context does not leak into the next plan.
- **`/compact`:** use during a long TDD session when context grows, with a focus instruction such as "keep the acceptance criteria, current red/green status and last commit SHA".
- **`--continue`:** use `claude --continue` to resume the most recent session in this repository after a break instead of re-explaining the task.
- Record when these commands are actually used, and what happened, in `docs/evidence/`.
