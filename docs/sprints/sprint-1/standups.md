# Sprint 1 standups

Async standups posted in the team Slack channel, copied here in their original order. Sprint plan: [p3-sprints.md](../../plans/p3-sprints.md). Dates come from the Slack screenshots; a date marked *(inferred)* was estimated from message order and timestamps. The first five standups were posted on November 23, the day before the planned sprint start, when Sprint 1 work had already begun.

| Partner | Standups |
| --- | --- |
| Jingyi Fu | 4 (01, 04, 06, 08) |
| Sihui Lyu | 5 (02, 03, 05, 07, 09) |

## Standup 01, November 23, 11:36 AM, Jingyi Fu

**Shared contract and app shell**

**Done:** Moved #15 and #23 to Sihui and updated the docs and Project board. Addressed Sihui's review on PR #1 and replied there. Merged PR #5 (issue template, #2). Opened PR #45 (design tokens and app shell, #4) and PR #46 (hook evidence, #12).

**Next:** Sihui to review PR #1 first, then PR #45 and PR #46, and to write the Sprint 1 planning notes (the course requires planning notes for each sprint; the scope is already set in docs/plans/p3-sprints.md and the Project board, so a few lines are enough: the sprint goal, a size estimate for each issue and any dependencies).

- Sihui's Sprint 1 issues: #30 progress rules, #31 reminder rules, #32 CI checks, #33 secret and dependency scan, #34 PR template, #35 acceptance scenarios.
- Jingyi's: #6 database, #7 auth, #8 Vercel deploy, #9 Gemini adapter, #10 capture, #11 first clarifying question.

**Blockers:** None. Sihui's #30 and #31 build on the contract in PR #1.

## Standup 02, November 23, 12:33 PM, Sihui Lyu

**Done:**
- Reviewed 4 PRs: approved #45 (app shell) and #46 (hook evidence); left comments on #47 (stack) and #1 (shared types)

**Next:**
- #34 PR template and #32 CI checks (lint, Prettier, typecheck, tests, coverage)
- #33 Gitleaks pre-commit + npm audit
- Plan files for progress (#30) and reminder (#31) rules, then TDD once #1 merges

**Blockers:**
- #30 / #31 code waits on #1. Need listDueForAllUsers (or similar) added for the reminder job
- Not blocked on #32 to #34

## Standup 03, November 23, 2:37 PM, Sihui Lyu

**Done:**
- Reviewed and approved #1, #45, #46, #47, #49, #51
- #34 PR template, merged (#48)
- #32 CI checks with Prettier and coverage, PR #50 (CI green)
- #30 progress rules with TDD, PR #53
- #31 reminder rules with TDD, PR #54

**Next:**
- #33 Gitleaks pre-commit + npm audit
- #35 first draft of acceptance scenarios

**Blockers:**
- Need review on #50, #53, #54. Please merge #50 first; it adds Prettier, so run npm run format on open branches after
- Stop hook blocks TDD red steps that include a stub file. Can we look at stop-tests.sh together?

## Standup 04, November 23 (inferred), 7:16 PM, Jingyi Fu

**Database, sign-in and review follow-ups**

**Done:** Merged #47 (stack, closes #8), #49 (database, #6) and #51 (sign-in and account isolation, #7); production now requires sign-in. Reviewed and approved Sihui's #48, #50, #53, #54, #55, #56, #57. Freed the Neon branch limit that broke the #56 and #57 previews and opened #60 so a PR's Neon branch is deleted when it closes. Fixed the Stop hook red-step blocker from Sihui's standup (#59) and the reminder key issue from the #54 review (#58). Updated the Sprint 1 status in the requirements checklist.

**Next:** #9 Gemini adapter, #10 capture and #11 first clarifying question.

**Blockers:** None. Sihui to review #58, #59 and #60, and merge her approved #54 to #57.

## Standup 05, November 23 (inferred), 8:44 PM, Sihui Lyu

**Done:**
- Merged: #50 CI checks, #53 progress rules (#30), #54 reminder rules (#31), #55 Gitleaks + npm audit (#33), #56 acceptance scenarios draft (#35), #57 #53 review fixes
- Reviewed and approved #58, #59, #60, #61, #62
- Opened #63: in-memory repositories (#52), all contract tests pass

**Next:**
- Custom skill v1
- Sprint planning notes tomorrow

**Blockers:**
- None. #63 needs your review
- To turn on the Gitleaks hook locally: `brew install gitleaks && git config core.hooksPath .githooks`

## Standup 06, November 24, 12:03 PM, Jingyi Fu

**Gemini, capture and Neon cleanup**

**Done:** Merged #61 (Gemini adapter, closes #9), #58, #59 and #60; a closed PR's Neon branch is now deleted automatically (checked on #60 itself). Opened #62 (capture from one sentence, #10) and fixed both points from Sihui's review: every save is checked and a failed save asks the user to resend. Reviewed Sihui's #63 (approved) and #64 (two changes requested).

**Next:** Real Gemini test on the #62 preview, then merge it; #11 first clarifying question.

**Blockers:** None. Sihui to merge main into #63 (one CLAUDE.md conflict; the push also redeploys its preview) and update #64.

## Standup 07, November 24, 10:20 PM, Sihui Lyu

**Done:**
- Merged #63: in-memory repositories, all contract tests pass (#52 closed)
- Opened #64: tdd-cycle skill v1 (#44)
- Reviewed and approved #65, #66, #67

**Next:**
- Sprint planning notes today
- Use tdd-cycle on #36 so the skill gets real use for v2

**Blockers:**
- None. #64 needs your review; it conflicts with #67 on the skills row in p3-requirements, so the second to merge keeps both lines

## Standup 08, November 25, 5:56 PM, Jingyi Fu

**Clarifying questions and follow-up fixes**

**Done:** Merged PR #66 (previews sign in with their own Neon Auth), PR #67 (clear-review skill and pre-push check, issue #28) and PR #65 (deadline questions, closes issue #11), after fixing both points from Sihui's review. Tested issue #11 on production. Opened PR #68 (an open question no longer counts as answered when a message only adds new tasks) and PR #69 (edited text after a failed send is saved as a new message), both found while testing. Approved PR #64.

**Next:** Start issue #13 (plan with time blocks).

**Blockers:** None. Sihui to review PR #68 and PR #69, and to merge main into PR #64 (keep both skill lines in p3-requirements) and fold in my two small points.

## Standup 09, November 26, 9:12 PM, Sihui Lyu

**Done:**
- Merged #64: tdd-cycle skill v1, with your two review points folded in (red-step rules now live in tdd-workflow.md; skill asks before pushing)
- Fixed #64's red Vercel check by syncing main (Neon branch limit, not code)
- Reviewed and approved #68 and #69 using your clear-review skill (first real use, for its v2)

**Next:**
- Start #36 preference rules early with tdd-cycle, so the skill gets real use for v2
- Sprint 1 retro on Nov 30

**Blockers:**
- None. Agreed with English only on #68; could you add it to the PRD?
