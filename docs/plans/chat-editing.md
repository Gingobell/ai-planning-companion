# Plan: Edit the plan through conversation (#17)

Approved by Gin on 2026-12-05.

## Context

The user changes tasks and time blocks in chat (PRD US-02, Section 6 "Plan changes"). An explicit edit to one item without a conflict takes effect at once and can be undone; changes the assistant proposes, and edits affecting several time blocks, are listed and saved only after the user confirms. Conflicts are explained instead of applied. Chat reuses the rules and saving of direct editing (#16, [direct-editing.md](direct-editing.md)) instead of a second set of rules.

#17 is not one of the TDD features in [p3-work-split.md](p3-work-split.md), so it follows plan, then tests, then implementation.

## Acceptance criteria (from issue #17, as testable statements)

- **C1** An explicit single-item request in chat is saved at once, through the same rules as a direct edit; the reply says what changed and offers Undo, which restores it.
- **C2** Changes affecting more than one block, or any change whose new value the user did not state (the assistant chose it), are saved as a proposed list and change nothing until the user presses Apply changes. Keep as is drops the list. Apply re-checks the latest saved state: a record changed since, or a new conflict, is explained and nothing is saved. An applied list can be undone as one edit. When the assistant chose times that overlap another block or a fixed commitment, the block starts when that ends, keeping its length; a time the user stated is never moved.
- **C3** A change made in chat shows in the Today and Week views, which read saved blocks through `loadSchedule`.
- A change with a conflict (the same reasons as direct editing) is explained in the reply and not saved.

Out of scope: applying only part of a list, typing "undo" in chat, task status (#30), the assistant proposing to move other blocks when work does not fit.

## Design

- **Extraction.** The existing capture call gets an optional `planChanges` field, so no extra model call. The prompt lists the user's accepted blocks in the next 14 days and their open tasks (at most 30 each), numbered, with titles and local times only. Each change names a block or task by number: `move-block` (new local start and end), `remove-block` or `edit-task` (title, deadline or its removal, estimate, priority), with `statedByUser`.
- **Rules** (`src/domain/editing/chat-changes.ts`): `planChatChanges` applies the changes in order to a working copy and then checks every changed record against the result with `blockTimeConflict`, `editTask` and `deadlineConflict`, so swapping two blocks is not a conflict. It returns the planned `EditedRecord`s, the refused changes with their conflicts, and whether confirmation is needed. `checkPlannedChanges` re-checks a list against the latest records before it is applied.
- **Saving** (`src/server/editing/apply.ts`): `commitPlannedChanges` is the existing all-or-nothing commit with an undo record and replanned reminders. A proposed list is a `PlanEdit` with status `proposed` and id `<message id>:proposal` (the column is text, so no migration). Undo skips proposed edits. `confirmProposal` re-checks and commits, which also removes the list; `declineProposal` removes it.
- **Chat** (`src/server/chat/plan-changes.ts`, called once from `captureMessage` after the block buttons and before scheduling): an applied change has the undo id `<message id>:edit`, so the thread shows Undo under the reply that made it. Buttons on the list call `answerPlanChanges`, which passes `changeChoice` to `captureMessage` as an exact answer with no extraction call. The reply facts gain `planChanged`, `planChangesProposed`, `planChangesRefused` and `planKeptAsIs`, worded by the model with a template fallback.
- **UI**: under the latest reply, a decision card lists the proposed changes with Apply changes and Keep as is, and an applied change shows Undo, which calls `undoLastEditAction`. Existing tokens and button styles only.

## Test map

1. `chat-changes.test.ts`: one stated move applies; two blocks need confirmation; an unstated change needs confirmation; overlapping and past times are refused with a reason; a swap of two blocks is not a conflict; one stated deadline change applies; a missing or unchanged record is skipped; a list is refused when a record changed or the time was taken.
2. `apply.test.ts`: a list is saved without changing the plan; confirm applies it and undo restores it as one edit; confirming after a record changed saves nothing; decline drops it; undo skips a proposed list.
3. `capture-message.test.ts`: the prompt lists blocks and tasks by number; C1 for a block (with undo) and a task; C2 with confirm, an unstated change and decline; a conflict explained and not saved; C3 through `loadSchedule`.
4. `action-input.test.ts`: `answerPlanChanges` refuses wrong arguments.
