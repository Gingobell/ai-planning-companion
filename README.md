# AI Planning Companion

A planning assistant you talk to instead of filling in forms. Tell it about a goal or task in a sentence, and it asks what it needs to know, turns the task into a concrete time block, checks in on your progress and adapts future plans to what you tell it.

Built by Jingyi Fu and Sihui Lyu for CS6983 Project 3.

- Live app: https://ai-planning-companion.vercel.app
- Product requirements: [docs/product/PRD.md](docs/product/PRD.md)
- Course requirements and where each one's evidence lives: [docs/plans/p3-requirements.md](docs/plans/p3-requirements.md)
- Sprint board: https://github.com/users/Gingobell/projects/2

## Status

All six user stories are built and deployed: chat capture and clarification, time-blocked plans you can edit, goal steps and progress, reminders and check-ins, remembered preferences, and the Mac companion's shortcut window. Mac notifications from the hidden companion come after the release (#40). Sprint 2 ends on December 10; release week (December 10 to 13) is for acceptance testing, the blog post and the demo video.

## How to use it

Sign up, then use the sidebar: Chat, Today, Week, Goals & tasks and Preferences. The app has four feature areas (PRD Section 5) and one user role.

**Chat**
- Tell it a goal or task in a sentence. It saves it at once, then asks what the plan needs, at most two questions at a time, starting with the deadline. Pick a numbered answer (or press its number key) or just type.
- No fixed date: it suggests a target date on a card. Accept saves it; Another date lets you give your own.
- Once a task has a deadline, it asks how long it takes (or offers its own estimate, marked Estimate, with Accept or Another estimate) and, the first time, when you usually work, unless you already told it. Then it proposes a time block on a card, such as Tue, Dec 1, 10:00 AM to 12:00 PM. Accept books it if the time is still free, otherwise it says why and proposes the next free slot; Another time offers the next free slot.
- A task without a deadline is never scheduled. If a task does not fit before its deadline, it says why and never moves the deadline: it offers the longest free stretch of at least 30 minutes as a shorter session, and suggests adding working hours or setting a new date yourself.
- Tell it about a goal, such as "I want to land a summer internship", or ask it to break one down, and it suggests up to five steps, each with its own estimate. Steps get no questions or time blocks until you accept them on the Goals page.
- Say you are stuck, such as "I'm stuck on my resume", and it asks what makes it hard. Your answer may bring one smaller first step (a suggestion, as above). The task is marked blocked only when something outside your control holds it up, such as waiting on someone.
- Tell it how you like to work, such as "I do interview practice best in the evening, 18:00 to 21:00", and later tasks of that kind are proposed in that window when one is free before the deadline; otherwise it says the preferred hours could not be met.
- Mention something like "I slept badly" and it asks whether that is just today or keeps happening, with a concrete suggestion. Just today is noted until the day ends and changes no plan; From now on saves the suggestion as a preference.
- Tell it a fixed commitment with a date and times, such as "I have a seminar on Tuesday December 15 from 2 pm to 4 pm". It is saved as Fixed and no block is planned over it. Repeating commitments, such as a weekly class, are not read from chat yet.
- Change the plan in chat, such as "move tomorrow's lab session to 7 pm" or "Lab 5 is now due Friday". One change you state exactly is saved at once, with Undo under the reply. Changes to several blocks, or where the assistant picks the new time, are listed on a card and saved only when you press Apply changes; Keep as is leaves the plan alone.
- A question you have not answered stays at the end of the chat under "Still waiting for your answer", also on a new day and after a check-in. Each day starts a new chat; saved items and open questions carry over.
- If the assistant or a save fails, the message says so and Try again sends the same thing again without saving anything twice.

**Today and Week**
- Today lists the day's time blocks and fixed commitments with a line for now. Week shows seven days as a grid on wide screens and as day lists on narrow ones, with Previous and Next week. Proposed blocks are marked Proposed and fixed commitments Fixed.
- Each accepted block has Edit: move it to another date and start time (same length) or remove it. The change is saved at once and shown at the top of the page with Undo for the latest edit.

**Goals & tasks**
- Each goal with its steps and how many are done. Accept, rename or reject a suggested step; report Some progress, Blocked or Done; correct a step's state or category; see each deadline (Due, or Target date when you agreed on it); change a goal's category; mark a goal reached when you decide it is. Completed and canceled goals are kept below.

**Preferences and reminders**
- View, correct or remove remembered preferences; a corrected or removed one is never used again.
- Set daily check-in times and choose which tasks get reminders. While the app is open, they appear at their time as browser notifications (after you press Turn on) and in a Reminders box at the top of the page; ones that came due while the app was closed are listed there without a notification.
- A check-in also appears in the chat, listing today's time blocks. Your next message that day counts as your answer (a progress update is not saved as a new task), and an unanswered check-in brings no follow-up.

**Mac companion**
- A menu bar app in [desktop/](desktop/README.md): `Cmd+Shift+Space` opens a small window with the same web chat, even when another app is in focus.

Everywhere: an edit that would clash (an overlap, a time already past, a block after its deadline) is not saved and the app says why, and every change made in chat shows on Today and Week.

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

- A chat message goes from the web app to a server action, which asks Gemini through the adapter to read it, passes what Gemini proposes through the domain rules, and saves the result through the data layer. Gemini only proposes; the rules decide what is saved.
- The domain rules never call out to the database, the model or the framework, so arrows only point into them.
- Every read and write goes through `getCurrentUser()`, whose repositories only reach the signed-in user's records.
- Reminders and check-ins run while the app is open: every minute the open page asks the server for what is due, and a delivered check-in is saved as a message in today's chat.
- Each pull request gets a Vercel preview with its own Neon database branch. Production deploys from `main` through GitHub Actions once CI passes.

Stack: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS v4, Neon PostgreSQL with Drizzle, Neon Auth, Google Gemini, Electron, Vitest, Playwright, Vercel and GitHub Actions. Each choice and its reason is in the tech stack table of [CLAUDE.md](CLAUDE.md).

## Built with Claude Code

All development was done with Claude Code. Each item below links to its configuration and to records of real use; the [requirements checklist](docs/plans/p3-requirements.md) has the full evidence per item.

| Course item | Where it is | Evidence of use |
| --- | --- | --- |
| CLAUDE.md with @imports and memory | [CLAUDE.md](CLAUDE.md) imports the PRD and the TDD protocol and indexes one rule file per area | `git log -- CLAUDE.md`; original `/init` output in [docs/evidence/01-init/](docs/evidence/01-init/); auto-memory in [docs/evidence/12-memory/](docs/evidence/12-memory/) |
| Skills, both iterated to v2 | [clear-review](.claude/skills/clear-review/SKILL.md) (PR reviews and the pre-push check), [tdd-cycle](.claude/skills/tdd-cycle/SKILL.md) (one red-green-refactor cycle) | [docs/evidence/11-skills/](docs/evidence/11-skills/) |
| Hooks | [.claude/settings.json](.claude/settings.json): PreToolUse partner check before `git push`, PostToolUse ESLint on edited files, Stop hook that runs the tests ([.claude/hooks/](.claude/hooks/)) | [docs/evidence/04-hooks/log.txt](docs/evidence/04-hooks/log.txt) |
| MCP server | Playwright MCP in [.mcp.json](.mcp.json), used by the simulated-user agent | [docs/evidence/15-acceptance-agent/](docs/evidence/15-acceptance-agent/) and [docs/acceptance/round-1.md](docs/acceptance/round-1.md) |
| Sub-agents | [security-reviewer](.claude/agents/security-reviewer.md), run on every feature; [simulated-user](.claude/agents/simulated-user.md), acceptance testing on the deployed app | [docs/evidence/16-security-review/](docs/evidence/16-security-review/), [docs/evidence/15-acceptance-agent/](docs/evidence/15-acceptance-agent/) |
| Parallel worktrees | Features built at the same time in separate git worktrees, each on its own branch | For example #85 and #86, #81 and #83; more in the checklist |
| Writer/reviewer PRs with C.L.E.A.R. and AI disclosure | Claude Code writes; the partner and an AI review job review with one point per C.L.E.A.R. letter; the [PR template](.github/pull_request_template.md) asks for the AI disclosure | [#1](https://github.com/Gingobell/ai-planning-companion/pull/1), [#88](https://github.com/Gingobell/ai-planning-companion/pull/88), [#92](https://github.com/Gingobell/ai-planning-companion/pull/92) and every PR since |

## Testing

- **Test-driven development.** Six features follow the full red-green-refactor protocol in [docs/engineering/tdd-workflow.md](docs/engineering/tdd-workflow.md), with failing tests committed before the code: time block recommendation ([log](docs/evidence/03-tdd/log.txt)), database and repositories ([log](docs/evidence/05-database/log.txt)), capture and clarification ([capture](docs/evidence/09-capture/), [clarification](docs/evidence/10-clarification/)), progress rules ([log](docs/evidence/06-progress/log.txt)), reminder rules ([evidence](docs/evidence/07-reminders/)) and preference rules ([evidence](docs/evidence/14-preferences/)). Later features also had their tests written first, recorded in the other folders of [docs/evidence/](docs/evidence/).
- **Unit tests** (Vitest) cover the domain rules in `src/domain/`, including boundaries, empty input and daylight saving days.
- **Integration tests** run the server actions, the auth route and every repository against a real PostgreSQL in memory (PGlite), with two accounts to check that one never reaches the other's records.
- **End-to-end tests** (Playwright) in [e2e/](e2e/) run in CI against a production build of the app.
- **Coverage** is measured in CI with `npm run test:coverage`: 97% of lines and 89% of branches on `main` on December 9 (target 70%).
- Model calls use a test double, so tests need no database server, auth service or model key.

## CI/CD and security

The GitHub Actions pipeline has eight stages. Stages 1 to 5 run on every pull request and every push to `main`, stages 6 and 7 on pull requests, and stage 8 on `main`:

1. ESLint and Prettier
2. Type checking with `tsc --noEmit`
3. Unit and integration tests with coverage
4. Playwright end-to-end tests
5. `npm audit --audit-level=high` and a Gitleaks scan of the full history
6. AI PR review with `claude -p`, posted as a C.L.E.A.R. comment ([ai-review.yml](.github/workflows/ai-review.yml))
7. Vercel preview deploy, checked to load ([deploy.yml](.github/workflows/deploy.yml))
8. Production deploy on merge to `main`, only after every CI job passes ([deploy.yml](.github/workflows/deploy.yml)); Vercel does not deploy `main` itself

Security gates from the course's eight-gate pipeline:
- **Secrets detection:** a Gitleaks pre-commit hook (setup below) and Gitleaks in CI.
- **Dependency scanning:** `npm audit` in CI.
- **SAST:** the `security-reviewer` sub-agent checks each feature against the OWASP Top 10 rules in CLAUDE.md before the issue is marked done.
- **Security acceptance criteria:** in the [Definition of Done](docs/engineering/definition-of-done.md).

OWASP Top 10 awareness is documented under "Security" in [CLAUDE.md](CLAUDE.md).

## Team process

- **Sprints.** Sprint 1 ran November 24 to 30 and Sprint 2 December 1 to 10; release week is December 10 to 13. Dates, goals and owners are in [docs/plans/p3-sprints.md](docs/plans/p3-sprints.md), as GitHub milestones and on the [sprint board](https://github.com/users/Gingobell/projects/2).
- **Issues and branches.** Every piece of work starts as a GitHub Issue with testable acceptance criteria (issue template in `.github/ISSUE_TEMPLATE/`), is built on its own branch and merges through a reviewed pull request.
- **Reviews.** Each partner reviews the other's pull requests with one point per C.L.E.A.R. letter; the `clear-review` skill holds the steps.
- **Standups.** Each partner posts async standups in the team Slack channel.
- **Who does what.** Jingyi Fu: data model, database, accounts and hosting; chat with Gemini; capture, clarification, scheduling, goal steps and conflict explanations; editing the plan directly and in chat; check-ins in chat; integration tests; AI review and deploy stages. Sihui Lyu: progress, reminder and preference rules with their pages; Today and Week views; running reminders and check-ins; the Mac companion; Playwright and acceptance testing; CI check stages and security gates; the Playwright MCP server. Both: skills, sprints, standups, reviews of each other's pull requests, blog post and demo video. Details in [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md).

## Getting started

```bash
npm install
npm test            # run the tests
npm run typecheck
npm run lint
npm run dev         # http://localhost:3000
```

Tests need nothing else. The Playwright tests (`npm run build`, then `npm run test:e2e`) need only placeholder values for `DATABASE_NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET`, because the sign-in check reads them on every request.

To run the app against real services:

1. Copy `.env.example` to `.env.local`.
2. Set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to a Neon development branch.
3. Set `DATABASE_NEON_AUTH_BASE_URL` to that branch's Auth URL (Neon Console, Auth settings) and `NEON_AUTH_COOKIE_SECRET` to the output of `openssl rand -base64 32`.
4. Set `GEMINI_API_KEY` to a key from https://aistudio.google.com/apikey, created in a Google Cloud project without billing (free tier).
5. Run `npm run db:migrate`, then `npm run dev`. Every page except `/sign-in` and `/sign-up` asks you to sign in.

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

The pipeline needs the repository secret `VERCEL_TOKEN`, one of the secrets `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`, and the variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`; details are under Commands in [CLAUDE.md](CLAUDE.md).

## Read next

| To learn | Read |
| --- | --- |
| What the product does and its acceptance criteria | [docs/product/PRD.md](docs/product/PRD.md) |
| Course requirements, their status and evidence | [docs/plans/p3-requirements.md](docs/plans/p3-requirements.md) |
| Who owns each area and deliverable | [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md) |
| Sprint dates and goals | [docs/plans/p3-sprints.md](docs/plans/p3-sprints.md) |
| UI style and design rules | [DESIGN.md](DESIGN.md) |
| Stack, architecture, conventions and the rule file index for AI agents | [CLAUDE.md](CLAUDE.md) |
| How each feature was planned | `docs/plans/<feature>.md` |
