# Sprint 2 retrospective summary

**This is a summary reconstructed from documented project evidence, not notes from a retrospective meeting.** The sprint plan named a retrospective on December 10, and Standups 08 and 09 refer to it, but no notes from it were recorded. The sources are [p3-sprints.md](../../plans/p3-sprints.md), the [planning notes](planning.md), the [Sprint 2 standups](standups.md), the Sprint 2 and Release milestones, merged PRs and their reviews, [acceptance round 1](../../acceptance/round-1.md) and `docs/evidence/`. Release week (December 10 to 13) is included.

## Sprint goal

The core flow end to end, December 1 to December 10 ([plan](../../plans/p3-sprints.md#sprint-2-core-flow-end-to-end-december-1-to-december-10)): capture, clarification and scheduling on a deploy; direct and chat editing with undo; task breakdown and help when stuck; preferences learned in chat; the Goals, Preferences, Today and Week pages; running reminders and check-ins; the Mac companion; Playwright MCP, sub-agents, end-to-end tests and the CI deploy stages; and a first acceptance round.

## Accomplishments

The Sprint 2 milestone closed 24 of its 25 issues. #43 (Playwright end-to-end tests in CI) stayed open after phase 1 (#84).

- **Planning in chat:** #72 (a proposed block accepted in one step, #13), #85 (conflict explanations, #14), #87 (preferences in chat, #20, #21), #96 (steps for a goal, #18), #98 (help when stuck, #19), #101 (open questions stay in view and Try again, #22, #24).
- **Editing:** #80 (direct editing with undo, #16) and #93 (editing the plan through chat, #17).
- **Pages:** #76 (Preferences, #38), #81 (Goals, #37), #83 (Today and Week, #15).
- **Rules and reminders:** #73 (preference and temporary context rules, #36), #94 and #99 (reminders and check-ins in the open app and in chat, #23), #97 (reminder polling throttle, #95).
- **Mac companion:** #91 (shortcut and chat window, #39). Notifications (#40) were deferred past the release in #110.
- **Quality and delivery:** #77 (security-reviewer sub-agent and Definition of Done, #41), #78 (Playwright MCP and simulated-user tester, #42), #84 (end-to-end tests in CI, #43 phase 1), #88 (AI PR review and deploy stages, #26, #27), #90 and #100 (integration tests, #25), #89 (Mermaid diagram, #29).
- **Acceptance round 1** on production, December 8: 6 pass, 5 fail, 4 blocked (#109).
- **Release week:** fixes for every round 1 failure, in #103 and #111 to #118 (issues #104 to #108), and #102 (deadline and temporary condition caps).

## What went well

- **Parallel work with reviews in both directions.** Every feature PR was reviewed by the other partner, and the standups state merge orders for stacked or overlapping PRs (#93 before #101; #97 and #99 both changing `reminders/actions.ts`).
- **Reviews caught issues across features.** Examples: #72 booked a proposed block on Accept without re-checking that its time was still free (fixed before merge); #80's review exposed a reminder bug in `replanReminders` (fixed in #82); the #96 and #98 reviews noted that accepted steps have no deadline and so are never scheduled.
- **The acceptance round turned each failure into a tracked issue,** and all were closed within release week.
- **Scope was cut early and on the record.** #40 was raised as at risk on December 4, agreed by both partners, and recorded in the PRD (#110).

## What could be improved

- **The full acceptance round came late.** The scenarios were drafted on November 23 (#56), but the full set first ran on December 8, two days before the sprint ended. It found gaps between features that each passed their own tests:
  - fixed commitments were respected by scheduling but could not be entered (E2 and E3, #104)
  - the Goals page did not show deadlines that capture had saved (A1 and A2, #103)
  - undo was refused after moving a block that had already started (#107)
- **Duplicate work on #39.** Standup 04 offered to take #39 while Sihui had already started it; this was resolved in Standup 05.
- **Waiting on reviews.** Several standups list four or five PRs waiting for review (Standups 03, 08 and 09).
- **Preview access blocked checks.** Preview deploys sat behind Vercel login until Standup 04, which delayed page checks on previews.
- **Model limits slowed testing.** In round 1 the Gemini free tier was unavailable twice, and replies took 20 to 60 seconds.

## Lessons learned

- Unit and TDD tests prove each feature against its own rules. Only a run through shared user journeys shows whether the features fit together.
- Scope decisions are easier to make early and to record in the PRD, as with #40.
- Stating the merge order in standups kept overlapping PRs from overwriting each other.

## Action items

| Item | Status on December 13 |
| --- | --- |
| Fix every failure from acceptance round 1 | Done: #103, #111 to #118 |
| Acceptance round 2: rerun the failed and blocked scenarios, plus A5, A6, E4, E12 and E14; run E9 and M1 to M3 by hand | Open, #35 |
| Playwright end-to-end tests that need an account | Open, #43 |
| Mac notifications | Deferred past the release, #40 and #110 |
| Integration test for the goal category action | Open (Standup 09) |
