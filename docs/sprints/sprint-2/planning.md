# Sprint 2 planning notes

**These planning notes are reconstructed from the original plan and the GitHub records. They are not minutes of a planning meeting.** The sprint goal, owners and release-week plan come from [p3-sprints.md](../../plans/p3-sprints.md#sprint-2-core-flow-end-to-end-december-1-to-december-10), written before the sprint. The issue list and owners come from the Sprint 2 and Release milestones and the "Owner" field of each issue. The issues have no size field and no estimates were recorded, so **none are given here.**

- **Dates:** Sprint 2 runs December 1 to December 10, 2026. Release week runs December 10 to December 13.
- **Tracking:** the Sprint 2 and Release milestones, the "Sprint" iteration field on the [project board](https://github.com/users/Gingobell/projects/2), and [standups](standups.md).

## Sprint goal

The core flow end to end:
- capture, clarification and scheduling on a deploy
- direct and chat editing with undo
- task breakdown and help when stuck
- preferences learned in chat
- the Goals, Preferences, Today and Week pages
- running reminders and check-ins
- the Mac companion
- the testing and CI tooling
- the first acceptance round on December 7 to 8

## Issues

| Issue | Title | Owner |
| --- | --- | --- |
| #13 | Propose a time block the user can accept in one step | Jingyi Fu |
| #14 | Explain conflicts when work does not fit before a deadline | Jingyi Fu |
| #15 | Today and week views | Sihui Lyu |
| #16 | Edit tasks and time blocks directly, with undo | Jingyi Fu |
| #17 | Edit the plan through conversation | Jingyi Fu |
| #18 | Break down goals and estimate effort | Jingyi Fu |
| #19 | Help when the user feels stuck | Jingyi Fu |
| #20 | Learn and confirm preferences in chat | Jingyi Fu |
| #21 | Use confirmed preferences in later plans | Jingyi Fu |
| #22 | Bring back open questions | Jingyi Fu |
| #23 | Run reminders and check-ins | Sihui Lyu |
| #24 | Keep input and plan safe when an AI request or save fails | Jingyi Fu |
| #25 | Integration tests for route handlers and database writes | Jingyi Fu |
| #26 | CI stage for AI pull request review | Jingyi Fu |
| #27 | CI stages for preview and production deploys | Jingyi Fu |
| #28 | Custom skill (Jingyi), v1 to v2 | Jingyi Fu |
| #36 | Preference and temporary context rules | Sihui Lyu |
| #37 | Goals page with steps and progress | Sihui Lyu |
| #38 | Preferences and reminders page | Sihui Lyu |
| #39 | Mac companion shortcut and chat window | Sihui Lyu |
| #40 | Mac companion notifications | Sihui Lyu |
| #41 | Security review sub-agent and Definition of Done | Sihui Lyu |
| #42 | Playwright MCP and simulated-user tester | Sihui Lyu |
| #43 | Playwright end-to-end tests in CI | Sihui Lyu |

Release milestone: #29 (README Mermaid architecture diagram, Jingyi Fu) and #44 (custom skill v1 to v2, Sihui Lyu).

## Changes recorded during the sprint

These are taken from the [standups](standups.md) and PRs. They were not part of the original plan.
- #15 and #23 moved from Jingyi to Sihui (Sprint 1, Standup 01).
- #40 was raised as at risk on December 4 (Standup 03) and deferred past the release by agreement (Standups 04 to 09), recorded in the PRD in #110.
- #39 stayed with Sihui, who had already started it (Standup 05).
- Acceptance round 1 ran on December 8 on production (#109). Its failures were filed as #104 to #108 and fixed in #103 and #111 to #118.
