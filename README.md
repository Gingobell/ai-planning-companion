# AI Planning Companion

A planning assistant you talk to instead of filling in forms. Tell it about a goal or task in a sentence, and it asks what it needs to know, turns the task into a concrete time block, checks in on your progress and adapts future plans to what you tell it.

Built by Jingyi Fu and Sihui Lyu for CS6983 Project 3.

## Status

Live app: https://ai-planning-companion.vercel.app

Project 3 is being built in stages. Homework 4 is the first stage and is complete: the time block recommendation rules. Sprint 1 starts on November 24. The app shell is in place: run `npm run dev` and open http://localhost:3000 to see the sidebar with Chat, Today, Week, Goals & tasks and Preferences. Chat works: tell it a goal or task in a sentence and it saves it, then asks for the deadline of any task without one (at most two questions at a time). Pick a numbered answer under the question (or press its number key) or just type. A question you have not answered yet stays at the end of the chat under "Still waiting for your answer", also on a new day and after a check-in. If the assistant or a save fails, the message says so and Try again sends the same answer again without saving anything twice. If there is no fixed date, it suggests a target date on a card; Accept saves it, Another time lets you give your own date. Once a task has a deadline, it asks how long the task takes (or offers its own estimate, marked Estimate, for you to accept) and, the first time, when you usually work. Then it proposes a specific time block on a card, such as Tue, Dec 1, 10:00 AM to 12:00 PM: Accept books it if the time is still free (otherwise it says why and proposes the next free slot), Another time offers the next free slot. If the task does not fit before its deadline, the assistant says why (the deadline has passed, or how long the task needs against the longest free time in your working hours) and never moves the deadline: it offers the longest free stretch of at least 30 minutes as a shorter session on a card, and suggests adding working hours or setting a new date yourself. A task without a deadline is never scheduled. Tell it about a goal, such as "I want to land a summer internship", or ask it to break down one of your goals, and it suggests up to five concrete steps under that goal, each with its own estimate (said as its estimate, not yours). Steps are suggestions: they get no questions or time blocks until you accept them, and you accept, rename or reject (delete) each one on the Goals page. Say you are stuck on one of your tasks, such as "I'm stuck on my resume", and it first asks only what makes it hard. Your answer may bring one smaller first step under that task, again a suggestion with its own estimate that you accept or reject on the Goals page; the task is marked blocked only when you say something outside your control holds it up, such as waiting on someone, and you can change that on the Goals page. Tell it how you like to work, such as "I do interview practice best in the evening, 18:00 to 21:00", and it remembers that; later tasks of that kind are proposed in that window when one is free before the deadline, and otherwise it says the preferred hours could not be met. Mention something like "I slept badly" and it asks whether that is just today or keeps happening, with a concrete suggestion: Just today is noted until the day ends and changes no plan, From now on saves the suggestion as a preference. Preferences you correct or remove on the Preferences page are never used again. Tell it about a fixed commitment with a date and times, such as "I have a seminar on Tuesday December 15 from 2 pm to 4 pm", and it saves it as a fixed commitment: it shows as Fixed on Today and Week, and no time block is planned over it. Repeating commitments, such as a weekly class, are not read from chat yet. Today lists the day's time blocks and fixed commitments with a line for now; Week shows seven days as a grid on wide screens and as day lists on narrow ones, with Previous and Next week. Proposed blocks are marked Proposed and fixed commitments Fixed. Each accepted block has Edit: move it to another date and start time (same length) or remove it; the change is saved at once and shown at the top of the page with Undo for the latest edit. Changing a task's title, category, deadline, priority, estimate or goal works the same way on the server and appears with the Goals page. Goals & tasks lists each goal with its steps and how many are done: accept or reject a suggested step, report Some progress, Blocked or Done, rename a step, change its category or correct its state, see each deadline (Due, or Target date when you agreed on it), change a goal's category, and mark a goal reached when you decide it is; completed and canceled goals are kept below. An edit that would clash (an overlap, a time already past, a block after its deadline) is not saved, and the app says why; moving a block never moves the deadline. You can also change the plan in chat, such as "move tomorrow's lab session to 7 pm" or "Lab 5 is now due Friday": one change you state exactly is saved at once, the reply says what changed and Undo sits under it. Changes to more than one block, or changes where the assistant picks the new time ("move it to sometime tomorrow"), are shown as a list on a card and saved only when you press Apply changes; Keep as is leaves the plan as it was. Clashes are explained in the reply and not saved, and every change shows on Today and Week. While the app is open, daily check-ins and reminders for tasks you chose appear at their time as browser notifications (after you press Turn on) and in a Reminders box at the top of the page; reminders that came due while the app was closed are listed there without a notification. A check-in also appears in the chat, listing today's time blocks and asking how it is going; your next message that day counts as your answer (an update on your progress is not saved as a new task), and an unanswered check-in brings no follow-up. The other pages are placeholders until their features are built.

## Project 3 plan

**Features.** Six user stories, all in the first release: capture and organize goals and tasks in a sentence (US-01), build a realistic time-blocked plan (US-02), break large goals into steps and track progress (US-03), reminders and daily check-ins (US-04), remember confirmed preferences (US-05), and open the assistant with a Mac keyboard shortcut (US-06).

**Who does what.**
- Jingyi Fu: data model, database, accounts and hosting; chat with Gemini; capture, clarification and scheduling; direct editing; deploy stages in CI.
- Sihui Lyu: progress, reminder and preference rules with their pages; today and week views; running reminders and check-ins; the Mac companion; Playwright and acceptance testing; CI check stages and security gates; the Playwright MCP server.
- Both: skills, sprints, standups, reviews of each other's pull requests, blog post and demo video.

**When.** Sprint 1 runs November 24 to 30, Sprint 2 December 1 to 10, and release week December 10 to 13. We submit by December 13; the course deadline is December 15.

**Read next.**

| To learn | Read |
| --- | --- |
| What the product does and its acceptance criteria | [docs/product/PRD.md](docs/product/PRD.md) |
| Who owns each area and deliverable, and the boundaries between them | [docs/plans/p3-work-split.md](docs/plans/p3-work-split.md) |
| Sprint dates and goals for each partner | [docs/plans/p3-sprints.md](docs/plans/p3-sprints.md) |
| Course requirements and their status | [docs/plans/p3-requirements.md](docs/plans/p3-requirements.md) |
| UI style and design rules | [DESIGN.md](DESIGN.md) |
| Stack, architecture, conventions and the rule file index for AI agents | [CLAUDE.md](CLAUDE.md) |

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
    actions["Server actions<br/>src/server: chat, editing, goals, preferences<br/>every input checked with zod"]
    session["getCurrentUser()<br/>repositories bound to the signed-in user"]
    domain["Domain rules, pure TypeScript<br/>src/domain: capture, clarification,<br/>scheduling, editing, progress,<br/>preferences, reminders"]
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
- Reminders and check-ins run while the app is open: every minute the open page asks the server for what is due, and a delivered check-in is saved as a message in today's chat. Each preview deploy gets its own Neon database branch; production deploys from `main`.

## Homework 4

Homework 4 builds the scheduling core of the product: **time block recommendation** ([src/domain/scheduling/recommend-time-block.ts](src/domain/scheduling/recommend-time-block.ts)). Given a task with a deadline, the user's availability and existing commitments, it finds the earliest time block that fits, or explains why none does. Every later feature that schedules work relies on it.

It was built with Claude Code using Explore, Plan, Implement, Commit and strict test-driven development:

- Claude Code setup: [CLAUDE.md](CLAUDE.md) and [.claude/settings.json](.claude/settings.json), with the original `/init` output in [docs/evidence/01-init/](docs/evidence/01-init/)
- Plan: [docs/plans/time-block-recommendation.md](docs/plans/time-block-recommendation.md)
- Red, green and refactor commits: `git log --oneline`, with test runs recorded in [docs/evidence/03-tdd/log.txt](docs/evidence/03-tdd/log.txt)

## Getting started

```bash
npm install
npm test            # run the tests
npm run typecheck
npm run lint
npm run dev         # http://localhost:3000
```

**About the assistant's model.** The assistant uses Google's Gemini API on the free tier, where Google may use what is typed in chat to improve its products. Each request sends only what it needs: the current message, the time zone and the current time, plus the titles of tasks with an open deadline question and of what the message just saved, so the assistant can ask about them, your confirmed preferences, so it can tell which one a new task falls under, the titles of your active goals, so it can suggest steps for one you ask about, and the titles of up to 30 of your open tasks, so it can tell which one you say you are stuck on.

Tests need no database, auth service or model key; model calls use a test double. The Playwright tests (`npm run build`, then `npm run test:e2e`) need only placeholder values for `DATABASE_NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET`, because the sign-in check reads them on every request. To run the app against real ones, copy `.env.example` to `.env.local`, set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to a Neon development branch, set `DATABASE_NEON_AUTH_BASE_URL` to that branch's Auth URL (Neon Console, Auth settings) and `NEON_AUTH_COOKIE_SECRET` to the output of `openssl rand -base64 32`, set `GEMINI_API_KEY` to a key from https://aistudio.google.com/apikey created in a Google Cloud project without billing (free tier), then run `npm run db:migrate`. Every page except `/sign-in` and `/sign-up` asks you to sign in.

### Secret scan before every commit

A pre-commit hook runs [Gitleaks](https://github.com/gitleaks/gitleaks) on staged changes and blocks the commit if it finds a secret. Set it up once per clone:

```bash
brew install gitleaks
git config core.hooksPath .githooks
```

If Gitleaks is missing, the hook stops the commit and says how to install it. CI also scans the full history with Gitleaks and runs `npm audit --audit-level=high`.

### Pipeline and deploys

Every pull request runs the checks in CI, waits for its Vercel preview and checks that it loads, and gets one automated C.L.E.A.R. review from Claude Code as a comment. A merge to `main` deploys to production only after every CI job passes; Vercel no longer deploys `main` on its own. The repository needs the secret `VERCEL_TOKEN`, one of the secrets `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`, and the variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`; details are under Commands in [CLAUDE.md](CLAUDE.md).

Built with Next.js, TypeScript and Vitest. Stack decisions are recorded in [CLAUDE.md](CLAUDE.md).
