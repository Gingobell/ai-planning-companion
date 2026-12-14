# Sprint 1 retrospective summary

**This is a summary reconstructed from documented project evidence, not notes from a retrospective meeting.** The sprint plan named a retrospective on November 30, but no notes from it were recorded. The sources are [p3-sprints.md](../../plans/p3-sprints.md), the [planning notes](planning.md), the [Sprint 1 standups](standups.md), the Sprint 1 GitHub milestone, merged PRs and their reviews, and `docs/evidence/`. Points under "Lessons learned" and "Action items" are drawn from what the records show; where a later PR acted on a point, it is linked.

## Sprint goal

Foundations, November 24 to November 30 ([plan](../../plans/p3-sprints.md#sprint-1-foundations-november-24-to-november-30)): a shared contract of record types and data access interfaces, database, sign-in and a first deploy, chat capture and the first clarifying question, the progress and reminder rules with TDD, CI and secret scanning, a PR template, the first acceptance scenarios and version 1 of each custom skill.

## Accomplishments

The Sprint 1 milestone closed 16 of its 17 issues. #35 (acceptance scenarios and test rounds) stayed open by design, since its test rounds run in Sprint 2 and release week.

- **Shared contract and app shell:** #1 (record types and repository interfaces), #45 (design tokens and app shell, #4), #5 (issue template, #2).
- **Data, sign-in and deploy:** #47 (stack, #8), #49 (database, #6), #51 (sign-in and account isolation, #7), #63 (in-memory repositories passing the shared contract suite, #52), #66 (each preview uses its own Neon Auth).
- **Chat:** #61 (Gemini adapter, #9), #62 (capture from one sentence, #10), #65 (the most important missing question first, #11), plus fixes #68 and #69 found while testing.
- **Rules built with TDD:** #53 (progress and task state, #30) and #54 (reminders and check-ins, #31), with review fixes in #57 and #58.
- **Process and tooling:** #48 (PR template with C.L.E.A.R. and AI disclosure, #34), #50 (CI with Prettier and coverage, #32), #55 (Gitleaks and `npm audit`, #33), #56 (first draft of acceptance scenarios, #35), #46 (first hook runs, #12), #59 (Stop hook accepts a red step with a stub), #60 (delete a PR's Neon branch when it closes).
- **Custom skills, version 1:** #64 (tdd-cycle, #44) and #67 (clear-review with a pre-push partner check, #28).

## What went well

- **Agreeing on the shared contract first.** Sihui's review of #1 asked for the fields the progress, reminder and preference rules would need (task reminder opt-in, a progress report kind, a link from a corrected preference to its replacement, a check-in's answered state, and record versions). They were added before #53 and #54 were built on them.
- **Reviews found real defects.** Examples: #69 compared composer text untrimmed while the server trimmed it, so a retry could save twice; #68 recorded "English only" only in a feature plan, and it moved to the PRD in #70.
- **Blockers raised in a standup were fixed within the day.** The Stop hook blocking red steps (Standup 03) was fixed in #59, and the Neon branch limit that broke previews (Standup 04) led to #60.
- **Rules were built test-first,** with red and green commits and logs in `docs/evidence/06-progress/` and `docs/evidence/07-reminders/`.

## What could be improved

- **Merge order and shared files.** Several PRs edited the same rule files or depended on formatting. Examples: #50 added Prettier, so open branches had to be reformatted; #64 and #67 both edited the skills row in `p3-requirements.md`.
- **Preview deploys failed for reasons outside the code.** The Neon Free plan's 10-branch limit broke the #56, #57 and #64 previews until branches were freed.
- **A tool check ran on the wrong branch.** The pre-push hook from #67 checked the branch checked out when a command started, not the branch being pushed, so one push went through unchecked (`docs/evidence/11-skills/clear-review.txt`).
- **No written planning or retrospective notes.** Standups 01, 05 and 07 mention Sprint 1 planning notes, and Standup 09 mentions the November 30 retrospective, but neither was recorded in `docs/sprints/`.

## Lessons learned

- A short review of the shared types before building on them cost one round of changes and avoided later rework in the rules.
- A product scope decision belongs in the PRD, and a value that crosses from client to server needs the same handling on both sides. Both points were added to the clear-review checklist in v2 (#71).
- Automation that guards the workflow needs its own tests. The pre-push hook gained branch detection in #71 and a test script in #86.

## Action items

| Item | Follow-up |
| --- | --- |
| Iterate both custom skills to version 2 from real use | Done: #71 (clear-review), #75 (tdd-cycle) |
| Keep the Neon branch count under the limit | Done: #60 deletes a closed PR's branch |
| Check the pushed branch, including from a worktree, in the pre-push hook | Done: #71, #86 |
| Write retrospective notes when the retrospective is held | Not done for Sprint 1; this summary replaces them |
