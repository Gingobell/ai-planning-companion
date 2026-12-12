# AI Planning Companion

**[Open the app](https://ai-planning-companion.vercel.app) · [PRD](docs/product/PRD.md) · [Project 3 evidence](#project-3-evidence) · [Architecture](#architecture) · [Run locally](#getting-started)**

AI Planning Companion is a conversational planner for people balancing coursework, career goals and personal projects. Tell it what you need to do. It turns larger goals into manageable steps, finds time around existing commitments and checks in as your plans change.

Built by Jingyi Fu and Sihui Lyu for CS6983 Project 3.

## How it works

> “I need two hours to finish my report by Thursday at 5 pm.”

The planner asks for missing details, checks your working hours and fixed commitments, and proposes a work session. If two hours won’t fit, it can offer a shorter session. Accept it to see the session in **Week** and in **Today** on the scheduled day. If a meeting comes up, move the session in chat or on the calendar without changing the deadline.

You can also start with a goal like **“I want to prepare for interviews.”** Choose from suggested steps, review the assistant’s estimates and track progress at your own pace. A task can stay on your list without a date. The planner schedules it only after you provide or accept a deadline.

**Preferences** carry across days. If you prefer to practice in the evening, the planner looks for an evening slot first. At a daily check-in, you can report progress, explain what’s getting in the way or change the plan.

[Try the web app](https://ai-planning-companion.vercel.app/sign-in) · [See an example week](docs/evidence/22-today-week/week-wide-moved.png) · [Set up the Mac shortcut](desktop/README.md)

The optional Mac companion opens the same chat with `Cmd+Shift+Space`. While the app is open, it checks for reminders and check-ins once a minute.

## Project 3 evidence

| Area | Where to look |
| --- | --- |
| Application quality | [Six user stories](docs/product/PRD.md) · [Interface design](DESIGN.md) · [Acceptance scenarios](docs/acceptance/scenarios.md) · [Test results](docs/acceptance/round-1.md) |
| Claude Code mastery | [Development workflow](#built-with-claude-code) · [CLAUDE.md history](https://github.com/Gingobell/ai-planning-companion/commits/main/CLAUDE.md) · [Usage records](docs/evidence/) |
| Testing and TDD | [Test strategy and coverage](#testing) · [TDD protocol](docs/engineering/tdd-workflow.md) · [Playwright tests](e2e/signed-out.spec.ts) |
| CI/CD and production | [GitHub Actions runs](https://github.com/Gingobell/ai-planning-companion/actions) · [Deployments](https://github.com/Gingobell/ai-planning-companion/actions/workflows/deploy.yml) · [Security gates](#cicd-and-security) |
| Pair process | [Sprint plans](docs/plans/p3-sprints.md) · [Work split](docs/plans/p3-work-split.md) · [Peer reviews](#team-process) |
| Documentation and demo | [Product walkthrough](#how-it-works) · [Architecture diagram](#architecture) · [Local setup](#getting-started) |

The [requirements checklist](docs/plans/p3-requirements.md) maps individual criteria to supporting records.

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

A review caught a retry that could save a task twice if the user added a trailing space. We fixed the comparison and changed our review skill to ask whether the browser and server interpret the same input consistently. The [review record](docs/evidence/11-skills/clear-review.txt) traces that change from the original comment to version 2.

| Practice | Configuration and evidence |
| --- | --- |
| Shared context | [CLAUDE.md](CLAUDE.md) imports the PRD and TDD protocol. Compare the [initial setup](docs/evidence/01-init/) with the [auto-memory examples](docs/evidence/12-memory/). |
| Custom skills | [clear-review](.claude/skills/clear-review/SKILL.md) and [tdd-cycle](.claude/skills/tdd-cycle/SKILL.md) both reached v2. See [how each evolved](docs/evidence/11-skills/). |
| Hooks | [PreToolUse, PostToolUse and Stop](.claude/settings.json) check parallel work before a push, lint edits and run tests. [Scripts](.claude/hooks/) · [Run log](docs/evidence/04-hooks/log.txt) |
| Browser testing | The [simulated user](.claude/agents/simulated-user.md) uses [Playwright MCP](.mcp.json) to exercise the deployed app. [Agent output](docs/evidence/15-acceptance-agent/) |
| Security review | The [security reviewer](.claude/agents/security-reviewer.md) checks changes against [OWASP risks](CLAUDE.md#security-owasp-top-10-awareness). [Review reports](docs/evidence/16-security-review/) |

## Testing

**Coverage on December 9, 2026:** 97% of lines and 89% of branches in the web project. The course target is 70%. Each [CI run](https://github.com/Gingobell/ai-planning-companion/actions/workflows/ci.yml) reports its own measurements.

| Layer | Behavior under test |
| --- | --- |
| Unit | [Vitest scheduling tests](src/domain/scheduling/recommend-time-block.test.ts) cover missing deadlines, availability and conflicting commitments. |
| Integration | [Chat actions](src/server/chat/actions.test.ts) and [repository tests](src/data/postgres/repositories.test.ts) exercise persistence and account isolation with PGlite. |
| End to end | [Playwright in CI](e2e/signed-out.spec.ts) checks redirects and sign-in controls. [Deployed acceptance tests](docs/acceptance/round-1.md) cover signed-in interactions with the live model. |

**Follow a TDD cycle.** The scheduler needs a deadline before it can recommend a session. Trace the [failing test](https://github.com/Gingobell/ai-planning-companion/commit/5e23334a9a98692933b8c4851292e2176086af5e), [first passing implementation](https://github.com/Gingobell/ai-planning-companion/commit/760ef07332a342bd3047a24a0cee8bea9e0d708f) and [subsequent refactor](https://github.com/Gingobell/ai-planning-companion/commit/e6352c35895866034818671fb7c2b2a021cf5876) alongside the [test log](docs/evidence/03-tdd/log.txt).

More test-first records cover [repositories](docs/evidence/05-database/log.txt), [capture](docs/evidence/09-capture/), [clarification](docs/evidence/10-clarification/), [progress](docs/evidence/06-progress/log.txt), [reminders](docs/evidence/07-reminders/) and [preferences](docs/evidence/14-preferences/).

## CI/CD and security

| Trigger | Pipeline stages |
| --- | --- |
| Pull request or push to `main` | [CI](.github/workflows/ci.yml) runs lint and formatting, type checks, unit and integration tests with coverage, Playwright and security scans. |
| Pull request | [Claude review](.github/workflows/ai-review.yml) posts a C.L.E.A.R. comment when a PR opens or leaves draft. [Preview checks](.github/workflows/deploy.yml) verify the Vercel deployment backed by a separate Neon branch. |
| Successful CI on `main` | [GitHub Actions](.github/workflows/deploy.yml) deploys the tested commit to production on Vercel. |

Four security gates cover [secret detection before commit](.githooks/pre-commit), dependency scanning with `npm audit`, [security agent reviews](docs/evidence/16-security-review/) and the [security criteria in our Definition of Done](docs/engineering/definition-of-done.md). CI also scans the Git history with Gitleaks.

## Team process

Jingyi Fu led chat, scheduling, data access and deployment. Sihui Lyu led the calendar, progress tracking, reminders, Mac companion and browser testing. We planned [two sprints](docs/plans/p3-sprints.md), posted async standups and reviewed each other’s changes.

- **Parallel work.** The [Goals page](https://github.com/Gingobell/ai-planning-companion/pull/81) and [Today and Week views](https://github.com/Gingobell/ai-planning-companion/pull/83) were built concurrently in separate Git worktrees.
- **From issue to review.** Compare the [chat editing acceptance criteria](https://github.com/Gingobell/ai-planning-companion/issues/17) with the [implementation and review](https://github.com/Gingobell/ai-planning-companion/pull/93).
- **Writer and reviewer.** [PR #88](https://github.com/Gingobell/ai-planning-companion/pull/88) and [PR #92](https://github.com/Gingobell/ai-planning-companion/pull/92) show [C.L.E.A.R. reviews](CLAUDE.md#code-review-clear) and [AI disclosure](.github/pull_request_template.md) covering the tool, estimated contribution and human review.

[Team responsibilities](docs/plans/p3-work-split.md) · [Sprint board](https://github.com/users/Gingobell/projects/2)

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
