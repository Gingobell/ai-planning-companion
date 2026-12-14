# Project 3 requirements checklist

What the course asks for in Project 3, where each item stands, and where its evidence lives. The assignment page is the authority; this file is a working summary in our own words. Update an item's status and evidence in the same commit as the work that changes it (see "Keeping rule files current" in [CLAUDE.md](../../CLAUDE.md)).

Last reviewed: 2026-12-09.

Status values: **Done**, **Configured** (set up, real usage evidence still needed), **Partial**, **Planned** (approach chosen, not started), **Not started**.

## Deadlines and scoring

- Due December 15, 2026, 11:59 pm (assignment header; the body says finals week, December 14 to 20). Timezone not confirmed.
- The professor must approve the project idea in the #projects Slack channel at least one week before the deadline.
- 200 points: Application Quality 40, Claude Code Mastery 55, Testing & TDD 30, CI/CD & Production 35, Pair Process 25, Documentation & Demo 15.
- Individual grades can move by up to 10% if commits and reviews are clearly unbalanced between partners.
- Optional bonuses (not in scope unless we decide otherwise): property-based tests with fast-check, mutation testing with Stryker, an Agent SDK feature.

## Application

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| Polished, production-ready app solving a real problem; publicly deployed | Partial | Deployed at https://ai-planning-companion.vercel.app; product defined in [PRD](../product/PRD.md). Acceptance round 1 (#35) on production: 6 pass, 5 fail, 4 blocked; the failures are issues #104 to #108, with fixes in #103 and #111 to #118. [Round 2](../acceptance/round-2.md) on December 13: 14 pass, 2 fail |
| 2+ user roles or distinct feature areas | Done | Four distinct feature areas (PRD Section 5), all built: chat with the Mac companion, Today and Week, Goals and tasks, Preferences and reminders. Multiple user roles are not planned |
| Next.js full stack | Done | App Router pages for chat, Today, Week, Goals and Preferences plus sign-in and sign-up in `src/app/`; server actions in `src/server/` for chat, editing, goals, preferences and reminders; the auth API route in `src/app/api/auth/` |
| Database (PostgreSQL recommended) | Done | Neon PostgreSQL with a Drizzle schema, migrations and repositories ([#6](https://github.com/Gingobell/ai-planning-companion/issues/6), PR #49) |
| Authentication | Done | Neon Auth sign-up, sign-in and sign-out; every read and write scoped to the signed-in user ([#7](https://github.com/Gingobell/ai-planning-companion/issues/7), PR #51) |
| Hosting with preview deploys (Vercel) | Done | Production deploys from `main` through GitHub Actions after CI passes (#27); every pull request gets a preview deploy and its own database branch ([#8](https://github.com/Gingobell/ai-planning-companion/issues/8), PR #47) |

## Claude Code mastery

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| Comprehensive CLAUDE.md with modular @imports, conventions, architecture, testing strategy; evolution visible in git | Done | [CLAUDE.md](../../CLAUDE.md) imports the PRD and the TDD protocol; history in `git log -- CLAUDE.md`; original `/init` output in [docs/evidence/01-init/](../evidence/01-init/) |
| Auto-memory usage | Done | Two workflow memories used in later Sprint 1 sessions, in `docs/evidence/12-memory/auto-memory.txt` |
| At least 2 custom skills in `.claude/skills/`, with team usage evidence and at least one iterated v1 to v2 from real use (the Excellent rubric asks for 2+ iterated skills) | Done | Both skills iterated to v2 from real use. Jingyi: `clear-review` in `.claude/skills/clear-review/` (#28), v2 from real use on #65 to #70, evidence in `docs/evidence/11-skills/clear-review.txt`. Sihui: `tdd-cycle` in `.claude/skills/tdd-cycle/` (#44), v2 from real use on the preference rules (#36, PR #73), evidence in [docs/evidence/11-skills/tdd-cycle.txt](../evidence/11-skills/tdd-cycle.txt) |
| At least 2 hooks in `.claude/settings.json`: one PreToolUse or PostToolUse, one quality gate | Done | PreToolUse partner check before `git push`, PostToolUse lint and Stop test gate, see "Hooks" in [CLAUDE.md](../../CLAUDE.md); real runs recorded in [docs/evidence/04-hooks/log.txt](../evidence/04-hooks/log.txt) (#12) |
| At least 1 MCP server, shared `.mcp.json`, real workflow evidence | Done | Playwright MCP server in `.mcp.json` (#42); first real run in [docs/evidence/15-acceptance-agent/](../evidence/15-acceptance-agent/) |
| At least 1 agent option (custom sub-agents in `.claude/agents/`, agent teams, or an Agent SDK feature), with real usage | Done | `security-reviewer` sub-agent in `.claude/agents/` (#41), real run in `docs/evidence/16-security-review/`; `simulated-user` sub-agent (#42), first real run in [docs/evidence/15-acceptance-agent/](../evidence/15-acceptance-agent/) |
| Parallel worktrees: at least 2 features developed in parallel, visible in branch history | Done | Jingyi: on December 4, [#85](https://github.com/Gingobell/ai-planning-companion/pull/85) (`feat/explain-conflicts`) and [#86](https://github.com/Gingobell/ai-planning-companion/pull/86) (`fix/pre-push-worktree`) were built at the same time in separate git worktrees; [#87](https://github.com/Gingobell/ai-planning-companion/pull/87) and [#88](https://github.com/Gingobell/ai-planning-companion/pull/88) each had their own worktree too. Sihui: on December 4, [#81](https://github.com/Gingobell/ai-planning-companion/pull/81) (`feat/goals-page`) was built in a separate git worktree while [#83](https://github.com/Gingobell/ai-planning-companion/pull/83) (`feat/today-week`) was built in the main checkout |
| At least 2 writer/reviewer PRs: one agent writes, another reviews; C.L.E.A.R. in review comments; AI disclosure (% AI-generated, tool, human review) | Done | C.L.E.A.R. is defined in "Code review" in [CLAUDE.md](../../CLAUDE.md). First writer/reviewer PR: [#1](https://github.com/Gingobell/ai-planning-companion/pull/1), reviewed and merged. The PR template in `.github/pull_request_template.md` asks for the C.L.E.A.R. points and the AI disclosure. [#88](https://github.com/Gingobell/ai-planning-companion/pull/88), written with Claude Code, got a C.L.E.A.R. comment from the AI review job (`claude -p`, #26) and a C.L.E.A.R. approval from Sihui before it merged; since it merged, every new pull request gets the AI review, starting with [#92](https://github.com/Gingobell/ai-planning-companion/pull/92). Partner reviews with one point per letter: Sihui on [#85](https://github.com/Gingobell/ai-planning-companion/pull/85) to [#90](https://github.com/Gingobell/ai-planning-companion/pull/90), Jingyi on [#78](https://github.com/Gingobell/ai-planning-companion/pull/78) and [#81](https://github.com/Gingobell/ai-planning-companion/pull/81) to [#84](https://github.com/Gingobell/ai-planning-companion/pull/84) and [#91](https://github.com/Gingobell/ai-planning-companion/pull/91) |

## Testing and TDD

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| Strict red-green-refactor for at least 3 features, failing tests committed before implementation | Done (3 of 3) | Time block recommendation ([plan](time-block-recommendation.md), [log](../evidence/03-tdd/log.txt)), database and repositories ([plan](database.md), [log](../evidence/05-database/log.txt)), progress rules ([plan](progress-rules.md), [log](../evidence/06-progress/log.txt)). The other TDD features listed under Testing in [p3-work-split.md](p3-work-split.md) add more |
| Unit and integration tests (Vitest) | Done | Unit tests in `src/domain/`; database integration tests on PGlite (the shared repository suite and the two-account isolation tests); server action and auth route integration tests for chat, editing, auth, preferences and goals (#25) |
| At least 1 Playwright end-to-end test | Partial | Signed-out tests in `e2e/` run in CI (#43, [plan](e2e-tests.md)); the core flow and isolation tests against the public preview come next |
| 70%+ coverage | Done | Measured with `npm run test:coverage` and shown in the CI run summary; 97% of lines and 89% of branches on `main` on December 9 (86% of lines after #7). Not enforced as a threshold |

## CI/CD and security

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| GitHub Actions with all 8 stages passing: ESLint + Prettier, `tsc --noEmit`, unit/integration tests, Playwright E2E, `npm audit`, AI PR review (claude-code-action or `claude -p`), preview deploy, production deploy on merge to main | Done | `.github/workflows/ci.yml` runs ESLint, Prettier, `tsc --noEmit` and unit tests with coverage (#32), `npm audit` (#33) and Playwright on a local build (#43). `.github/workflows/ai-review.yml` posts an AI review with `claude -p` (#26); `.github/workflows/deploy.yml` checks each preview deploy and deploys production after CI passes on `main` (#27), so the Playwright job also gates production. All eight stages passed on `main` on December 6, the first production deploy through Actions after #88 merged |
| At least 4 security gates from the course's 8-gate pipeline | Done | Gates 1 and 2 are in place (#33): a Gitleaks pre-commit hook plus Gitleaks and `npm audit` in CI. Gate 3 (SAST): the `security-reviewer` sub-agent in `.claude/agents/` (#41), first real run in [docs/evidence/16-security-review/](../evidence/16-security-review/). Gate 7: security acceptance criteria in [docs/engineering/definition-of-done.md](../engineering/definition-of-done.md) (#41). The course's eight gates (Week 13, "AI Security & Code Quality"): 1 secrets detection (Gitleaks), 2 dependency scanning, 3 SAST, 4 DAST, 5 container scanning, 6 license compliance, 7 security acceptance criteria, 8 SBOM. Gate 3 runs on every feature, with records for #14, #16, #18, #19, #20, #21, #23 and PRs #72, #76, #82, #83 and #84. OWASP Top 10 awareness in CLAUDE.md is done but is not one of the eight |

## Pair process

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| At least 2 sprints, each with planning and a retrospective | Partial | Sprint 1 (November 24 to 30) and Sprint 2 (December 1 to 10) planned with dates, goals and owners in [p3-sprints.md](p3-sprints.md), as GitHub milestones and in the [project board](https://github.com/users/Gingobell/projects/2). Planning notes and retrospectives in [Sprint 1](../sprints/sprint-1/) and [Sprint 2](../sprints/sprint-2/) are reconstructed from these plans, the milestones, PRs and standups, since no meeting notes were recorded and no issue estimates exist. Partial until notes from real meetings exist |
| GitHub Issues with acceptance criteria as testable specs; a branch per issue; PR reviews with C.L.E.A.R. | Done | Issues #2 to #44 and #52 from the feature template, later ones such as #79, #95 and #103 to #108 from acceptance and reviews; one branch per issue; partner C.L.E.A.R. reviews on the feature PRs from #47 on (see the writer/reviewer row) and an AI C.L.E.A.R. review on every PR since #88 |
| At least 3 async standups per sprint per partner (12 entries for 2 sprints) | Done | Copied from Slack: [Sprint 1](../sprints/sprint-1/standups.md) (Jingyi 4, Sihui 5), [Sprint 2 and release week](../sprints/sprint-2/standups.md) (Sprint 2: Jingyi 3, Sihui 6; release week: 1 each) |

## Documentation and demo

| Requirement | Status | Evidence or next step |
| --- | --- | --- |
| Clear README with a Mermaid architecture diagram | Done | Architecture diagram in the [README](../../README.md) (#29), with reminder delivery (#23) and the Mac companion (#39) drawn as built |
| Pair-written technical blog post (Medium, dev.to or similar) | Done | Published on DEV.to under both names; link in the Project 3 Deliverables document |
| 5 to 10 minute demo video covering the app and the Claude Code workflow | Partial | Part 1 (4:12) recorded by Jingyi; Part 2, the combined cut and the upload still to do |
| Individual 500-word reflection per partner | Done | Both written in the Project 3 Deliverables document |
| Showcase form (project name, URLs, thumbnail, video, blog) | Not started | Form link is in the Project 3 Deliverables document; needs the video and thumbnail before submitting |
| Repository with full Claude and MCP configuration; public production app; all-green pipeline | Done | Claude configuration in `.claude/` (settings, hooks, skills, agents) and the Playwright MCP server in `.mcp.json`; public app at https://ai-planning-companion.vercel.app; all eight pipeline stages green on `main` |
