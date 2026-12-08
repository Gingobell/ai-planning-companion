# Plan: Break down goals and estimate effort (#18)

## Context

PRD US-01: "If the user does not know how long something will take, the assistant helps break it down and offers an estimate for review." PRD US-03: "The assistant proposes concrete steps linked to the original goal. The user can edit, accept, or reject them." PRD Section 6 ("Preferences and context"): the assistant's own suggestions are never treated as user facts.

Issue #18 acceptance criteria:
1. Proposed steps are saved as tasks linked to the goal with acceptance "proposed".
2. The user can edit, accept or reject each step; rejected steps are removed.
3. An estimate made by the assistant is marked as an estimate, not a user fact.

The effort question for a single task (ask how long it takes, or offer an estimate the user agrees to) was built in #13. What is left is proposing steps for a goal, each with an estimate.

Accepting, rejecting (deleting) and renaming a proposed step are built on the Goals page in #81 (#37, Sihui), with their own rules in `src/domain/progress/step-acceptance.ts`. #18 does not duplicate them and changes none of Sihui's files: criterion 2 is met through the Goals page once #81 merges, and both are checked together on the preview then. #18 adds the chat side: proposing and saving steps, marking their estimates, and keeping proposed steps out of questions and scheduling, so rejecting a step leaves no blocks, questions or reminders behind.

Not a TDD-list feature (p3-work-split.md): tests are written before the implementation and committed first, without red/green labels.

## Acceptance criteria (testable)

- **S1 Steps for a new goal.** When a message adds a goal and gives no tasks of its own for it, the model may propose steps. They are saved before the reply as tasks with `goalId` set to that goal and `acceptance: "proposed"`. A retry of the same message saves no second copy.
- **S2 Steps for an existing goal.** When the user asks to break down one of their active goals, which the model sees as a numbered list of titles, the steps are linked to that goal. A step pointing at no goal, an unknown number, or a goal that is not active is dropped.
- **S3 Suggestions are not planned.** A proposed step gets no deadline, no deadline or effort question, and no time block. `nextSchedulingSteps` skips proposed tasks even when one has a deadline.
- **S4 Estimates stay the assistant's.** A step's estimate is saved only when it is a valid duration (`isValidMinutes`), with `estimateSource: "assistant"`. The reply calls it "my estimate".
- **S5 Edit and remove.** The existing `editTask` rules (#16) rename a proposed step, and editing its estimate makes it the user's. Removing a step leaves no record that points at it.
- **S6 Limits.** At most 5 steps per goal; empty titles, titles over the text limit and titles that repeat an existing or earlier step of the same goal (ignoring case) are dropped.

## Design

- `src/server/chat/capture-schema.ts`: the extraction gains optional `steps`: `{ goalIndex?, existingGoalIndex?, title, minutes? }`. `capturePrompt` lists the user's active goals by number (titles only). The system prompt says when to propose 2 to 5 concrete steps, that `minutes` is the model's own estimate, and that steps never carry a deadline. Same single extraction call.
- `src/domain/capture/goal-steps.ts` (new, pure): `planGoalSteps(steps, context)` returns proposed tasks under S2, S4 and S6. Ids are `${messageId}:step:${n}`, so a retry finds them. Category comes from the goal; priority medium, not started, reminders off, no deadline.
- `src/server/chat/capture-message.ts`: saves the steps after the goals. The tasks captured from the message (which get deadline questions and scheduling) do not include steps; the result returns them as `steps`.
- `src/domain/scheduling/next-steps.ts`: proposed tasks are skipped.
- `src/server/chat/reply-schema.ts`: `ReplyFacts.stepsProposed?: { goal; steps: { title; estimate? }[] }[]`. The model presents them as suggestions, says each estimate is its own, and says the user can accept, edit or reject each step on the Goals page and that nothing is planned until then. `templateReply` says the same.

No record, schema or migration change.

## Tests

- `src/domain/capture/goal-steps.test.ts`: S2, S4, S6.
- `src/domain/scheduling/next-steps.test.ts`: S3 (proposed task with a deadline is skipped).
- `src/server/chat/capture-message.test.ts`: S1, S3, S4 (facts and template), S5 (rename and estimate through `editTask`, remove).

## Out of scope

Accept and reject buttons in chat (the Goals page in #81 has them), sub-steps of a task (`parentTaskId`), help when the user feels stuck (#19), and showing estimates on the Goals page.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`. On the preview with Gemini: "I want to land a summer internship" gets steps with estimates in the reply. Accept and reject on the Goals page are checked after #81 merges.
