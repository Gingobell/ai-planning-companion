# Sprint 1 planning notes

**These planning notes are reconstructed from the original plan and the GitHub records. They are not minutes of a planning meeting.** The sprint goal and owners come from [p3-sprints.md](../../plans/p3-sprints.md#sprint-1-foundations-november-24-to-november-30), written before the sprint. The issue list, owners and dependencies come from the Sprint 1 milestone and the "Owner" and "Notes" fields of each issue. Standups 01, 05 and 07 mention separate planning notes with a size estimate per issue, but none were recorded, and the issues have no size field. **No estimates are given here.**

- **Dates:** November 24 to November 30, 2026.
- **Tracking:** the Sprint 1 milestone, the "Sprint" iteration field on the [project board](https://github.com/users/Gingobell/projects/2), and [standups](standups.md).

## Sprint goal

Foundations: the shared contract, database, sign-in and a first deploy, chat capture and the first clarifying question, the progress and reminder rules with TDD, CI and security checks, the PR template, the first acceptance scenarios and version 1 of each custom skill.

## Issues

| Issue | Title | Owner | Dependency or note from the issue |
| --- | --- | --- | --- |
| #2 | Add an issue template with testable acceptance criteria | Jingyi Fu | |
| #3 | Shared record types and data access interfaces | Jingyi Fu | PR #1 |
| #4 | Design tokens and app shell | Jingyi Fu | |
| #6 | Database and schema for shared records | Jingyi Fu | Depends on #3 |
| #7 | Authentication and account isolation | Jingyi Fu | |
| #8 | First Vercel deploy with preview deploys | Jingyi Fu | |
| #9 | Gemini adapter behind a provider-neutral interface | Jingyi Fu | |
| #10 | Capture a goal or task from one sentence and save it first | Jingyi Fu | Built with TDD |
| #11 | Ask the most important missing question first | Jingyi Fu | Built with TDD |
| #12 | Record the first real hook runs | Jingyi Fu | |
| #30 | Progress and task state rules | Sihui Lyu | Built with TDD; uses the types from #3 |
| #31 | Reminder and check-in rules | Sihui Lyu | Built with TDD |
| #32 | CI checks: lint, Prettier, typecheck, unit tests and coverage | Sihui Lyu | |
| #33 | Secret scan and dependency scan | Sihui Lyu | |
| #34 | Pull request template with C.L.E.A.R. and AI disclosure | Sihui Lyu | |
| #35 | Acceptance scenarios and test rounds | Sihui Lyu | Test rounds continue into Sprint 2 |
| #52 | In-memory repositories that pass the shared contract suite | Sihui Lyu | Added during the sprint, from the PR #49 review |

Custom skills: #28 (Jingyi) is in the Sprint 2 milestone and #44 (Sihui) in the Release milestone, because each covers versions 1 and 2. [p3-sprints.md](../../plans/p3-sprints.md) plans version 1 of each in Sprint 1.

## Dependencies recorded at the start

- Sihui's #30 and #31 build on the contract in PR #1 (Standups 01 and 02).
- #6 depends on #3.
- Merge #50 (Prettier) before the other open PRs, which are then reformatted (Standup 03).
