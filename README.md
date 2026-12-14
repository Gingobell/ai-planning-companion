# AI Planning Companion

**[Open the app](https://ai-planning-companion.vercel.app) · [PRD](docs/product/PRD.md) · [Project 3 evidence](#project-3-evidence) · [Architecture](#architecture) · [Run locally](#getting-started)**

AI Planning Companion helps students turn a list of deadlines into a weekly schedule they can follow. Describe your goals, coursework and existing commitments in chat. The planner breaks goals into steps and suggests work sessions that fit around your classes and other plans. **You decide what goes on your calendar.**

Built by Jingyi Fu and Sihui Lyu for CS6983 Project 3.

## How it works

> “I have a design review on Monday. I need an hour to finish my slides and 30 minutes to rehearse. I want both done by Sunday evening.”

You can state your usual working hours in chat. The planner checks those hours and your commitments, then asks for any missing details. You can choose **Another date**, **Another estimate** or **Another time** to revise a suggestion.

In this example, you accept two suggestions for Saturday morning. Both sessions appear in **Week** and in **Today** on Saturday.

| Saturday | Task |
| --- | --- |
| 10:00 to 11:00 am | Finish my slides |
| 11:00 to 11:30 am | Rehearse |

If a meeting comes up, move rehearsal in chat or on the calendar. The Sunday deadline stays the same. If the full session no longer fits, the planner explains the conflict and can suggest a shorter one.

## Core features

The four areas share the same tasks, schedule and preferences.

| Area | What you can do |
| --- | --- |
| Chat and Mac companion | Capture a task, describe a one-time commitment with a date and times, or revise a plan in conversation. The optional [Mac companion](desktop/README.md) opens the same chat with `Cmd+Shift+Space`. |
| Today and Week | See accepted sessions alongside fixed commitments, add or remove a fixed commitment, move a session and report progress. [View an example week](docs/evidence/22-today-week/week-wide-moved.png). |
| Goals and tasks | Break a goal into steps, review estimates in chat, then edit, accept or reject suggestions on the Goals page. Tasks can stay undated until you provide or accept a deadline. |
| Preferences and reminders | Save preferred working hours, correct remembered preferences and set check-in times. While the app is open, it checks for reminders and check-ins once a minute. |

## Project 3 evidence

| Area | Where to look |
| --- | --- |
| Application quality | [Six user stories](docs/product/PRD.md) · [Interface design](DESIGN.md) · [Acceptance scenarios](docs/acceptance/scenarios.md) · [Acceptance results](docs/acceptance/) |
| Claude Code mastery | [Development workflow](#built-with-claude-code) · [CLAUDE.md history](https://github.com/Gingobell/ai-planning-companion/commits/main/CLAUDE.md) · [Usage records](docs/evidence/) |
| Testing and TDD | [Test strategy and coverage](#testing) · [TDD protocol](docs/engineering/tdd-workflow.md) · [Playwright tests](e2e/signed-out.spec.ts) |
| CI/CD and production | [GitHub Actions runs](https://github.com/Gingobell/ai-planning-companion/actions) · [Deployments](https://github.com/Gingobell/ai-planning-companion/actions/workflows/deploy.yml) · [Security gates](#cicd-and-security) |
| Pair process | [Sprint plans](docs/plans/p3-sprints.md) · [Work split](docs/plans/p3-work-split.md) · [Peer reviews](#team-process) |
| Documentation | [Product walkthrough](#how-it-works) · [Core features](#core-features) · [Architecture diagram](#architecture) · [Local setup](#getting-started) |

## Architecture

**Gemini interprets requests. The application decides which changes are valid.** For example, “move it to the evening” gives the planner room to suggest a time. “Move it to 7 pm” fixes the time. If seven is unavailable, the planner explains the conflict instead of silently moving the session to eight.

```mermaid
flowchart TB
  mac["Mac companion · Electron"] -->|opens| web["Web app · Next.js and React"]
  web -->|sign in| auth["Neon Auth"]
  web -->|chat, edits and reminders| actions["Server actions on Vercel"]
  actions --> rules["Planning rules · TypeScript"]
  actions <--> model["Language model adapter · Zod"]
  model <--> gemini["Gemini"]
  actions --> session["User-scoped repositories"]
  session --> db[("Neon Postgres · Drizzle")]
```

The web app uses Next.js 16, React 19, strict TypeScript and Tailwind CSS v4. The [chat service](src/server/chat/capture-message.ts) checks model output against a schema before applying the [planning rules](src/domain/). Those rules run independently of Gemini and the database. Chat and calendar edits use the same conflict checks. The [session layer](src/server/session.ts) restricts data access to the signed-in user.

<details>
<summary>What the app sends to Gemini</summary>

The app uses the Gemini API free tier. Google may use submitted content to improve its products.

- **Interpreting a request:** the message, local time and time zone, open questions and related task titles, confirmed preferences, active goal titles, up to 30 scheduled blocks with times and up to 30 open tasks with deadlines.
- **Writing a reply:** structured facts such as saved items, proposals, questions and reasons a requested change could not be made.
- **Writing a check-in:** the titles and times of today’s scheduled tasks.

See the [model adapter](src/llm/) and [architecture decisions](CLAUDE.md#architecture-decisions).

</details>

## Built with Claude Code

We used Claude Code to explore product requirements, write tests and implement features in parallel. Shared instructions kept both sessions aligned on planning rules. We reviewed each other’s changes and used what we learned to improve our [review skill](docs/evidence/11-skills/clear-review.txt).

| Practice | Configuration and evidence |
| --- | --- |
| Shared context | [CLAUDE.md](CLAUDE.md) imports the PRD and TDD protocol. Compare the [initial setup](docs/evidence/01-init/) with the [auto-memory examples](docs/evidence/12-memory/). |
| Custom skills | [clear-review](.claude/skills/clear-review/SKILL.md) and [tdd-cycle](.claude/skills/tdd-cycle/SKILL.md) both reached v2. See [how each evolved](docs/evidence/11-skills/). |
| Hooks | [PreToolUse, PostToolUse and Stop](.claude/settings.json) check parallel work before a push, lint edits and run tests. [Scripts](.claude/hooks/) · [Run log](docs/evidence/04-hooks/log.txt) |
| Browser testing | The [simulated user](.claude/agents/simulated-user.md) uses [Playwright MCP](.mcp.json) to exercise the deployed app. [Agent output](docs/evidence/15-acceptance-agent/) |
| Security review | The [security reviewer](.claude/agents/security-reviewer.md) checks changes against [OWASP risks](CLAUDE.md#security-owasp-top-10-awareness). [Review reports](docs/evidence/16-security-review/) |

## Testing

**Web coverage measured December 9, 2026:** 97% of lines and 89% of branches. Each [CI run](https://github.com/Gingobell/ai-planning-companion/actions/workflows/ci.yml) reports its own measurements.

| Layer | Behavior under test |
| --- | --- |
| Unit | [Vitest scheduling tests](src/domain/scheduling/recommend-time-block.test.ts) cover missing deadlines, availability and conflicting commitments. |
| Integration | [Chat actions](src/server/chat/actions.test.ts) and [repository tests](src/data/postgres/repositories.test.ts) exercise persistence and account isolation with PGlite. |
| End to end | [Playwright in CI](e2e/signed-out.spec.ts) checks redirects and sign-in controls. [Production acceptance tests](docs/acceptance/) cover signed-in interactions with the live model. |

**Three documented red-green-refactor cycles** cover [time block recommendations](docs/evidence/03-tdd/log.txt), [database persistence](docs/evidence/05-database/log.txt) and [task progress](docs/evidence/06-progress/log.txt).

**Follow the scheduling example.** The scheduler needs a deadline before it can recommend a session. Trace the [failing test](https://github.com/Gingobell/ai-planning-companion/commit/5e23334a9a98692933b8c4851292e2176086af5e), [first passing implementation](https://github.com/Gingobell/ai-planning-companion/commit/760ef07332a342bd3047a24a0cee8bea9e0d708f) and [subsequent refactor](https://github.com/Gingobell/ai-planning-companion/commit/e6352c35895866034818671fb7c2b2a021cf5876) alongside the [test log](docs/evidence/03-tdd/log.txt).

Additional test-first records cover [capture](docs/evidence/09-capture/), [clarification](docs/evidence/10-clarification/), [reminders](docs/evidence/07-reminders/) and [preferences](docs/evidence/14-preferences/).

## CI/CD and security

The eight pipeline stages run across pull requests and the main branch. Production deployment requires a successful CI run on the same commit.

| Trigger | Pipeline stages |
| --- | --- |
| Pull request or push to `main` | [CI](.github/workflows/ci.yml) runs lint and formatting, type checks, unit and integration tests with coverage, Playwright and security scans. |
| Pull request | [Claude review](.github/workflows/ai-review.yml) posts a C.L.E.A.R. comment when a PR opens or leaves draft. [Preview checks](.github/workflows/deploy.yml) verify the Vercel deployment backed by a separate Neon branch. |
| Successful CI on `main` | [GitHub Actions](.github/workflows/deploy.yml) deploys the tested commit to production on Vercel. |

Four security gates cover [secret detection before commit](.githooks/pre-commit), dependency scanning with `npm audit`, [security agent reviews](docs/evidence/16-security-review/) and the [security criteria in our Definition of Done](docs/engineering/definition-of-done.md). CI also scans the Git history with Gitleaks.

## Team process

We planned [two sprints](docs/plans/p3-sprints.md), shared async standups and reviewed each other’s changes. The [work split](docs/plans/p3-work-split.md) connects each area to its owner.

| Contributor | Primary areas |
| --- | --- |
| Jingyi Fu | Chat, scheduling, data access and deployment |
| Sihui Lyu | Calendar, progress tracking, reminders, Mac companion and browser testing |

- **Parallel work.** The [Goals page](https://github.com/Gingobell/ai-planning-companion/pull/81) and [Today and Week views](https://github.com/Gingobell/ai-planning-companion/pull/83) were built concurrently in separate Git worktrees.
- **From issue to review.** Compare the [chat editing acceptance criteria](https://github.com/Gingobell/ai-planning-companion/issues/17) with the [implementation and review](https://github.com/Gingobell/ai-planning-companion/pull/93).
- **Writer and reviewer.** [PR #88](https://github.com/Gingobell/ai-planning-companion/pull/88) and [PR #92](https://github.com/Gingobell/ai-planning-companion/pull/92) show [C.L.E.A.R. reviews](CLAUDE.md#code-review-clear) and [AI disclosure](.github/pull_request_template.md) covering the tool, estimated contribution and human review.

[Sprint board](https://github.com/users/Gingobell/projects/2)

## Getting started

Use Node.js 22 and npm. From the repository root, install dependencies and run the unit and integration tests without a database server or model credentials.

```bash
npm ci
npm test
```

### Run the web app

1. Copy [`.env.example`](.env.example) to `.env.local`.
2. Set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for a Neon development branch.
3. Set `DATABASE_NEON_AUTH_BASE_URL` to that branch’s Neon Auth URL. Generate `NEON_AUTH_COOKIE_SECRET` with `openssl rand -base64 32`.
4. Set `GEMINI_API_KEY` with a key from [Google AI Studio](https://aistudio.google.com/apikey).
5. Run the following commands and open [localhost:3000](http://localhost:3000).

```bash
npm run db:migrate
npm run dev
```

<details>
<summary>Local checks and Playwright</summary>

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test:coverage
npx playwright install chromium
npm run build
npm run test:e2e
```

For the signed-out tests without service credentials, use the temporary auth settings in the [CI workflow](.github/workflows/ci.yml). The [Mac companion](desktop/README.md) has its own setup and tests.

</details>

<details>
<summary>Contributor setup and deployment secrets</summary>

Install [Gitleaks](https://github.com/gitleaks/gitleaks) and enable the pre-commit hook once per clone. On macOS with Homebrew, run the following commands.

```bash
brew install gitleaks
git config core.hooksPath .githooks
```

The hook blocks a commit if Gitleaks is missing or finds a secret. For GitHub Actions, configure the secret `VERCEL_TOKEN` and either `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`. Set `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` as repository variables. See [workflow configuration](CLAUDE.md#commands).

</details>
