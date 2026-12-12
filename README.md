# AI Planning Companion

**[Open the app](https://ai-planning-companion.vercel.app) · [PRD](docs/product/PRD.md) · [Try a task](#try-a-task) · [Architecture](#architecture) · [Run locally](#getting-started) · [Project 3 evidence](#project-3-evidence)**

A deadline tells you when work is due. AI Planning Companion helps you find time to do it. Describe a task in chat, review a proposed time, and accept it to put it on your calendar.

Built by Jingyi Fu and Sihui Lyu for CS6983 Project 3.

## Try a task

1. Sign up or sign in. In **Chat**, type “My lab report is due next Thursday at 5 pm.”
2. Answer any questions about effort and working hours. Review the suggested time before you accept it.
3. Open **Week** to find the session. Move it with **Edit**, then use **Undo** to restore it.

The planner needs a deadline you supplied or accepted. If the work cannot fit, it explains why and may offer a shorter session. It leaves the deadline alone.

## What you can do

One account gives you access to four feature areas.

| Area | What to try |
| --- | --- |
| **Chat** | Capture a task, add a one-time commitment with a date and start and end times, or ask to move several sessions. Review proposed changes together before applying them. |
| **Today and Week** | Add or remove a fixed commitment, see proposed and accepted sessions, and move a session with Undo. |
| **Goals & tasks** | Try “I want to prepare for a job interview.” Edit, accept or reject suggested steps, then track progress or ask for help when stuck. |
| **Preferences and reminders** | Save preferred work times, correct a preference, set a daily check-in and choose tasks for reminders. |

On macOS, the [optional companion](desktop/README.md) opens the same chat with `Cmd+Shift+Space`. Reminder delivery requires the app to be open. The hidden Mac companion does not send notifications.

<details>
<summary>How scheduling, corrections and check-ins work</summary>

- **Deadlines and estimates.** A suggested target date needs your approval. Choose **Another date** or **Another estimate** to replace a suggestion. You can include your usual working hours in the first message. A shorter session must be at least 30 minutes.
- **Goals.** A breakdown can suggest up to five steps at a time. Suggested steps stay out of the schedule until accepted. Tell the assistant what makes a task hard to get help finding a smaller first step.
- **Edits.** A single exact change in chat can take effect immediately with Undo. Changes involving multiple sessions or times chosen by the assistant require confirmation. The app checks for conflicts before accepting a proposed block. Chat supports one-time commitments, not recurring events.
- **Preferences.** Try “I prefer interview practice between 6 and 9 pm.” The planner looks for a matching slot before the deadline. A temporary condition can apply just for today. You decide whether to keep a preference.
- **Daily chat.** Saved items and open questions carry over to the next day. When available, **Try again** resends a failed request. Your first reply after a daily check-in counts as your answer that day.
- **Reminders.** Enable browser notifications to see alerts while the app is open. Missed reminders appear in the app when you return.

</details>

## Project 3 evidence

| Course requirement | Where to verify it |
| --- | --- |
| Application quality | [Product requirements](docs/product/PRD.md) · [Architecture diagram](#architecture) · [First acceptance run](docs/acceptance/round-1.md) |
| Claude Code mastery | [Configuration and usage evidence](#built-with-claude-code) · [CLAUDE.md history](https://github.com/Gingobell/ai-planning-companion/commits/main/CLAUDE.md) |
| Testing and TDD | [Test strategy and coverage](#testing) · [Red, green and refactor logs](docs/evidence/03-tdd/log.txt) · [Playwright tests](e2e/signed-out.spec.ts) |
| CI/CD and production | [GitHub Actions](https://github.com/Gingobell/ai-planning-companion/actions) · [Deployments](https://github.com/Gingobell/ai-planning-companion/actions/workflows/deploy.yml) · [Security gates](#cicd-and-security) |
| Pair process | [Sprint plans](docs/plans/p3-sprints.md) · [Work split](docs/plans/p3-work-split.md) · [Reviewed changes](https://github.com/Gingobell/ai-planning-companion/pulls?q=is%3Apr+is%3Amerged) |
| Documentation and demo | [User guide](#what-you-can-do) · [Architecture diagram](#architecture) · [Mac companion](desktop/README.md) |

See the [full course checklist](docs/plans/p3-requirements.md) for individual requirements and supporting records.

## Architecture

```mermaid
flowchart TB
  user([User])

  subgraph clients[Clients]
    web["Web app in the browser<br/>Chat, Today, Week, Goals, Preferences"]
    mac["Mac companion, Electron, in desktop/<br/>shortcut opens a small window<br/>with the web chat"]
  end

  subgraph vercel["Next.js app on Vercel"]
    proxy["Sign-in check<br/>src/proxy.ts"]
    pages["Pages and components<br/>src/app, src/components"]
    actions["Server actions<br/>src/server: chat, editing, goals,<br/>preferences, reminders<br/>every input checked with zod"]
    session["getCurrentUser()<br/>repositories bound to the signed-in user"]
    domain["Domain rules, pure TypeScript<br/>src/domain: capture, clarification,<br/>scheduling, editing, progress,<br/>preferences, reminders, schedule views"]
    llm["LanguageModel adapter<br/>src/llm, answers checked with zod"]
    data["Data layer, Drizzle<br/>src/data/postgres"]
    authApi["Auth API route<br/>src/app/api/auth"]
    runner["Reminder and check-in delivery<br/>src/server/reminders, run every minute<br/>while the app is open"]
  end

  gemini[("Google Gemini API")]
  neon[("Neon Postgres<br/>app tables")]
  neonAuth[("Neon Auth<br/>users in the neon_auth schema")]

  user --> web
  user --> mac
  mac -- loads --> web
  web --> proxy --> pages
  web -- sign in --> authApi --> neonAuth
  pages --> actions
  actions --> domain
  actions --> session --> data --> neon
  actions --> llm --> gemini
  web -- every minute --> runner
  runner --> domain
  runner -- words check-ins --> llm
  runner -- check-ins in chat --> data
  neonAuth --- neon
```

- A chat message goes from the web app to a server action, which asks Gemini through the adapter to read it, passes what Gemini proposes through the domain rules, and saves the result through the data layer. The rules decide which suggestions the app can save.
- The domain rules never call out to the database, the model or the framework, so arrows only point into them.
- Every read and write goes through `getCurrentUser()`, whose repositories only reach the signed-in user's records.
- Reminders and check-ins run while the app is open: every minute the open page asks the server for what is due, and a delivered check-in is saved as a message in today's chat.
- Each pull request gets a Vercel preview with its own Neon database branch. Production deploys from `main` through GitHub Actions once CI passes.

Stack: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4, Neon PostgreSQL with Drizzle, Neon Auth, Google Gemini, Electron, Vitest, Playwright, Vercel and GitHub Actions. Each choice and its reason is in the tech stack table of [CLAUDE.md](CLAUDE.md).

## Built with Claude Code

We used Claude Code to implement and review changes. For example, a review caught a duplicate-save risk when a message was retried with extra whitespace. We added a check for inconsistent input handling to our [review skill](docs/evidence/11-skills/clear-review.txt).

| Course item | Where it is | Evidence of use |
| --- | --- | --- |
| CLAUDE.md with @imports and memory | [CLAUDE.md](CLAUDE.md) imports the PRD and the TDD protocol and indexes one rule file per area | [File history](https://github.com/Gingobell/ai-planning-companion/commits/main/CLAUDE.md). Original `/init` output in [docs/evidence/01-init/](docs/evidence/01-init/). Auto-memory in [docs/evidence/12-memory/](docs/evidence/12-memory/) |
| Skills, both iterated to v2 | [clear-review](.claude/skills/clear-review/SKILL.md) (PR reviews and the pre-push check), [tdd-cycle](.claude/skills/tdd-cycle/SKILL.md) (one red-green-refactor cycle) | [Review skill changes](docs/evidence/11-skills/clear-review.txt) and [TDD skill changes](docs/evidence/11-skills/tdd-cycle.txt) |
| Hooks | [.claude/settings.json](.claude/settings.json): PreToolUse partner check before `git push`, PostToolUse ESLint on edited files, Stop hook that runs the tests ([.claude/hooks/](.claude/hooks/)) | [docs/evidence/04-hooks/log.txt](docs/evidence/04-hooks/log.txt) |
| MCP server | Playwright MCP in [.mcp.json](.mcp.json), used by the simulated-user agent | [docs/evidence/15-acceptance-agent/](docs/evidence/15-acceptance-agent/) and [docs/acceptance/round-1.md](docs/acceptance/round-1.md) |
| Sub-agents | [security-reviewer](.claude/agents/security-reviewer.md) for code changes and [simulated-user](.claude/agents/simulated-user.md), acceptance testing on the deployed app | [docs/evidence/16-security-review/](docs/evidence/16-security-review/), [docs/evidence/15-acceptance-agent/](docs/evidence/15-acceptance-agent/) |
| Parallel worktrees | Features built at the same time in separate git worktrees, each on its own branch | [#81](https://github.com/Gingobell/ai-planning-companion/pull/81) and [#83](https://github.com/Gingobell/ai-planning-companion/pull/83) |
| Writer/reviewer PRs with C.L.E.A.R. and AI disclosure | A partner and an automated reviewer check Claude Code changes. The [PR template](.github/pull_request_template.md) asks for the tool, AI contribution and human review. | [#1](https://github.com/Gingobell/ai-planning-companion/pull/1), [#88](https://github.com/Gingobell/ai-planning-companion/pull/88), [#92](https://github.com/Gingobell/ai-planning-companion/pull/92) |

## Testing

- **Test-driven development.** Six features follow the full red-green-refactor protocol in [docs/engineering/tdd-workflow.md](docs/engineering/tdd-workflow.md), with failing tests committed before the code: time block recommendation ([log](docs/evidence/03-tdd/log.txt)), database and repositories ([log](docs/evidence/05-database/log.txt)), capture and clarification ([capture](docs/evidence/09-capture/), [clarification](docs/evidence/10-clarification/)), progress rules ([log](docs/evidence/06-progress/log.txt)), reminder rules ([evidence](docs/evidence/07-reminders/)) and preference rules ([evidence](docs/evidence/14-preferences/)). Later features also had their tests written first, recorded in the other folders of [docs/evidence/](docs/evidence/).
- **Unit tests** (Vitest) cover the domain rules in `src/domain/`, including boundaries, empty input and daylight saving days.
- **Integration tests** run the server actions, the auth route and every repository against a real PostgreSQL in memory (PGlite), with two accounts to check that one never reaches the other's records.
- **End-to-end tests** use [Playwright](e2e/signed-out.spec.ts) to check signed-out redirects and the sign-in page in CI. The [acceptance report](docs/acceptance/round-1.md) covers signed-in scenarios on the deployed app.
- **Coverage** is measured in CI with `npm run test:coverage`: 97% of lines and 89% of branches on `main` on December 9 (target 70%).
- Model calls use a test double, so tests need no database server, auth service or model key.

## CI/CD and security

The GitHub Actions pipeline has eight stages. [Stages 1 to 5](.github/workflows/ci.yml) run on every pull request and every push to `main`, stages 6 and 7 on pull requests, and stage 8 on `main`:

1. ESLint and Prettier
2. Type checking with `tsc --noEmit`
3. Unit and integration tests with coverage
4. Playwright end-to-end tests
5. `npm audit --audit-level=high` and a Gitleaks scan of the full history
6. AI review when a pull request opens or leaves draft, using `claude -p`, posted as a C.L.E.A.R. comment ([ai-review.yml](.github/workflows/ai-review.yml))
7. Vercel preview deploy, checked to load ([deploy.yml](.github/workflows/deploy.yml))
8. Production deploy on merge to `main`, only after every CI job passes ([deploy.yml](.github/workflows/deploy.yml))

Security gates from the course's eight-gate pipeline:
- **Secrets detection:** a Gitleaks pre-commit hook (setup below) and Gitleaks in CI.
- **Dependency scanning:** `npm audit` in CI.
- **Security review:** the [security reviewer](.claude/agents/security-reviewer.md) checks changes against the OWASP Top 10 rules in CLAUDE.md before the issue is marked done.
- **Security acceptance criteria:** in the [Definition of Done](docs/engineering/definition-of-done.md).

OWASP Top 10 awareness is documented in [CLAUDE.md](CLAUDE.md#security-owasp-top-10-awareness).

## Team process

- **Sprints.** Sprint 1 ran November 24 to 30 and Sprint 2 ran December 1 to 10. Dates, goals and owners are in [docs/plans/p3-sprints.md](docs/plans/p3-sprints.md), as GitHub milestones and on the [sprint board](https://github.com/users/Gingobell/projects/2).
- **Issues and branches.** We track acceptance criteria in [issues](https://github.com/Gingobell/ai-planning-companion/issues?q=is%3Aissue) and review changes on feature branches. See [chat editing](https://github.com/Gingobell/ai-planning-companion/issues/17) and [its pull request](https://github.com/Gingobell/ai-planning-companion/pull/93).
- **Reviews.** Each partner reviews the other's pull requests with one point per C.L.E.A.R. letter. See the [review procedure](.claude/skills/clear-review/SKILL.md).
- **Standups.** Each partner posts async standups in the team Slack channel.

| Contributor | Main areas |
| --- | --- |
| Jingyi Fu | Chat and scheduling, plan editing, data and authentication, integration tests, AI review and deployment |
| Sihui Lyu | Calendar views, progress, preferences, reminders, Mac companion, Playwright, acceptance testing and CI checks |
| Both | Claude Code skills, sprint planning, peer reviews, technical blog and demo |

## Getting started

Use Node.js 22 to match CI. For interface conventions, see the [design guide](DESIGN.md).

```bash
npm ci
npm test            # run the tests
npm run typecheck
npm run lint
npm run format:check
```

Unit and integration tests need no service credentials. The Playwright tests (`npm run build`, then `npm run test:e2e`) need only placeholder values for `DATABASE_NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET`, because the sign-in check reads them on every request.

To run the app against real services:

1. Copy `.env.example` to `.env.local`.
2. Set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to a Neon development branch.
3. Set `DATABASE_NEON_AUTH_BASE_URL` to that branch's Auth URL (Neon Console, Auth settings) and `NEON_AUTH_COOKIE_SECRET` to the output of `openssl rand -base64 32`.
4. Set `GEMINI_API_KEY` to a key from https://aistudio.google.com/apikey, created in a Google Cloud project without billing (free tier).
5. Run `npm run db:migrate`, then `npm run dev` and open [localhost:3000](http://localhost:3000). Every page except `/sign-in` and `/sign-up` asks you to sign in.

The Mac companion has its own setup in [desktop/README.md](desktop/README.md).

**About the assistant's model.** The assistant uses Google's Gemini API on the free tier, where Google may use what is sent to improve its products. Each call sends only what it needs:
- Reading a message: the message, your time zone and the current time, the titles of tasks with an open question, your confirmed preferences, the titles of your active goals, and up to 30 of your scheduled time blocks (title and time) and open tasks (title and deadline), so it can tell which item you mean.
- Wording the reply: only the facts the app has just saved, such as titles, deadlines and proposed times.
- Wording a check-in: the titles and times of today's time blocks.

### Secret scan before every commit

A pre-commit hook runs [Gitleaks](https://github.com/gitleaks/gitleaks) on staged changes and blocks the commit if it finds a secret. Set it up once per clone:

```bash
brew install gitleaks
git config core.hooksPath .githooks
```

If Gitleaks is missing, the hook stops the commit and says how to install it.

### Pipeline secrets

The pipeline needs the repository secret `VERCEL_TOKEN`, one of the secrets `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`, and the variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. See Commands in [CLAUDE.md](CLAUDE.md).
