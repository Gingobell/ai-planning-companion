# Plan: Edit tasks and time blocks directly, with undo (#16)

Approved by Gin on 2026-12-04.

## Context

The user edits a task or a time block directly; a single edit without a conflict applies at once and can be undone (PRD US-02, Section 6 "Plan changes"). Sihui's Today and Week views (#15) and her `/goals` page call the edit and undo actions built here ([p3-work-split.md](p3-work-split.md), "Today and week"). This issue delivers the rules, storage and server actions; the buttons and forms live in her pages.

Gin chose:

- **Undo is stored in the database**, as a `PlanEdit` record per edit, so it survives a reload, works from the Mac companion, and #17 (chat edits that touch several blocks) can reuse it.
- **Rules and server actions only**, no new UI.

## Acceptance criteria (from issue #16, as testable statements)

- **E1** A single edit without a conflict is saved immediately, and the action returns what changed (before and after) so the view can show it.
- **E2** The user can undo the last edit. Undo restores the records as they were before it, and only the latest edit can be undone, once.
- **E3** An edit that would cause a conflict is explained and not applied. Block conflicts: the end is not after the start, the start is in the past, the block ends after its task's deadline, or it overlaps another block or a fixed commitment (touching edges are fine). Task conflicts: an empty title, an estimate that is not a whole number of minutes from 1 to 1440, a deadline in the past, a deadline earlier than the end of one of the task's blocks, removing the deadline while the task has blocks, or a goal that does not exist. Undo is a conflict when it would restore a block into a time that is now taken or has ended; a block that has started but not ended can be put back where it was (#107).
- **E4** Moving or removing a block never changes the task or its deadline.
- **E5** Every change builds on the latest saved state and is saved completely or not at all. Each edit names the version of the record the user saw; if the record changed since, the edit is a conflict. Undo is a conflict when any record it would restore changed after the edit. When a later save fails, the earlier saves of the same edit are reverted. Saves and removals both check the version, and only the latest `PlanEdit` per user is kept (both from the security review of this branch).

Out of scope: task status (Sihui's progress rules, #30), fixed commitments, several blocks at once (#17).

## Design

**Record** (`src/domain/records.ts`): `PlanEdit` with `changes` (each `{ target: "task" | "time-block", before?, after? }`, where `before` is missing for a created record and `after` for a removed one), `madeAt` and `status: "applied" | "undone"`. Table `plan_edits` with `changes` as jsonb; repository `planEdits`; one line in the in-memory store.

**Pure rules** in `src/domain/editing/`, Temporal only, `now` passed in:

- `editBlock`: move (new start and end) or remove. Returns `edited` with the new record or a removal, `unchanged`, or `conflict` with a reason. Never returns a task.
- `editTask`: title, category, deadline (a new deadline from the user is `external`; a changed one keeps its source), priority, estimate (source `user`) and goal link. `null` clears an optional field.
- `undoEdit`: the writes that restore the edit's `before` records, or a conflict.

**Server** in `src/server/editing/`:

- `input.ts` checks every argument with zod (Definition of Done item 7).
- `apply.ts` reads the latest records through the scoped repositories, runs the rule, saves the record, then the `PlanEdit`. If a save fails, it reverts the saves already made, following the pattern in `src/server/preferences/apply.ts`. It then calls `replanReminders`, so a moved or removed block updates its reminders.
- `actions.ts` holds `editTaskAction`, `editBlockAction`, `removeBlockAction` and `undoLastEditAction`. Each returns `{ status: "saved"; changes }` or `{ status: "error"; error }`.

## Test map, in cycle order

1. E3, E4: `editBlock` conflicts and a clean move or removal (`edit-block.test.ts`).
2. E3: `editTask` conflicts and clean edits (`edit-task.test.ts`).
3. E2, E5: `undoEdit` restores, refuses changed records and taken times (`undo-edit.test.ts`).
4. E1, E5: `apply.ts` on the in-memory store: saves and returns changes, a stale version is refused, a failed `PlanEdit` save reverts the record, undo works once, and reminders follow a moved block (`apply.test.ts`).
5. Inputs: wrong types, ids and instants are refused (`input.test.ts`).
