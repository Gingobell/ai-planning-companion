# Plan: Goals page with steps and progress (#37, US-03)

## Context

PRD US-03: the assistant proposes steps linked to a goal and the user can edit, accept or reject them; users report partial progress, mark steps complete and correct completion records; completed steps stay visible under their goal, and feedback refers to what was actually done. PRD Section 6 ("Tasks and progress"): five task states, partial work stays in progress unless the user reports a blocker, and a goal is complete only when the user confirms its outcome.

The progress rules exist in `src/domain/progress/` (#30). This page lets the user act on them directly; chat (#18, #19) uses the same rules. Like #38, it is not a TDD feature: the new step rules and every server action get tests on the in-memory store (#52), and layout is checked by lint, typecheck, a build and a look at desktop and 400 px width. It reuses the controls from the preferences page (#76), so it is built after #76 merges.

Out of scope: proposing steps (#18), help when stuck (#19), scheduling (#13, #15).

## Acceptance criteria

- **G1 Goals with their steps.** Each active goal lists its steps (tasks with that `goalId`) with their state, and shows "n of m steps done" from `goalProgress`. Completed steps stay listed under the goal, marked done in words and color. Tasks without a goal are listed under "Other tasks". Completed goals are listed last, collapsed, with their steps.
- **G2 Proposed steps.** Steps the assistant proposed (`acceptance: "proposed"`) are labeled "Suggestion" (blue). The user accepts one (it becomes `accepted`) or rejects it (it is deleted, since it was never the user's own record). The user can rename a step before or after accepting it.
- **G3 Report progress.** For an open step: "Some progress", "Blocked" and "Done" go through `applyProgressReport`, and a `ProgressReport` record is saved with the change. A report on a completed or canceled step is refused with a message.
- **G4 Correct a record.** Any step's state can be set to any of the five states through `correctTaskStatus`, for example reopening a step marked done by mistake.
- **G5 Goal completion.** When every step is done, the goal shows "All steps are done. Has the goal been reached?" with a button; only that button completes the goal (`confirmGoalCompleted`). A goal is never completed automatically.
- **G6 Safe saves.** Every action reads and writes only through `getCurrentUser()` and builds on the latest saved record; a failure shows "Not saved, please try again" and keeps the input (PRD Section 7).
- **G7 Layout.** DESIGN.md tokens and control sizes only; goals are sections and steps are hairline rows (section 7); state never relies on color alone; works at 400 px width.

## Design

- `src/domain/progress/step-acceptance.ts`: `acceptStep(task)` and `rejectStep(task)` (`{ kind: "accepted" | "unchanged" | "reject" | "refused" }`), refusing to reject a step the user already accepted. Tests first.
- `src/server/goals/apply.ts`: the work of each action on scoped repositories, tested on the in-memory store.
- `src/server/goals/actions.ts`: thin server actions calling `apply.ts` and `refresh()`.
- `src/app/(app)/goals/page.tsx` and `src/components/goals/`: server page, client rows reusing `ActionButton` and `ActionForm` from `src/components/preferences/controls.tsx` (moved to a shared place if both pages need it).

## Tests

- `step-acceptance.test.ts`: accept a proposed step; accepting an accepted step is unchanged; reject a proposed step; rejecting an accepted step is refused.
- `apply.test.ts`: each action changes the right record; a report saves a `ProgressReport`; a report on a done step is refused; goal completion only through its action; another user's goal or step id finds nothing.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`; then a look on the preview at desktop and 400 px width.
