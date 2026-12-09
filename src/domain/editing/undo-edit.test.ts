import { describe, expect, it } from "vitest";
import { undoEdit, type UndoInput } from "@/domain/editing/undo-edit";
import type { FixedCommitment, PlanEdit, Task, TimeBlock } from "@/domain/records";

const NOW = "2026-12-04T16:00:00Z";

const task: Task = {
  id: "task-1",
  userId: "user-1",
  version: 3,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-06T07:59:00Z", source: "external" },
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
};

const renamed: Task = { ...task, version: 4, title: "Lab 5 report" };

const block: TimeBlock = {
  id: "task-1:block",
  userId: "user-1",
  version: 2,
  taskId: "task-1",
  start: "2026-12-04T17:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

const moved: TimeBlock = { ...block, version: 3, start: "2026-12-05T17:00:00Z", end: "2026-12-05T19:00:00Z" };

const edit = (changes: PlanEdit["changes"], status: PlanEdit["status"] = "applied"): PlanEdit => ({
  id: "edit-1",
  userId: "user-1",
  version: 1,
  changes,
  madeAt: "2026-12-04T15:50:00Z",
  status,
});

const input = (latest: PlanEdit | undefined, overrides: Partial<UndoInput> = {}): UndoInput => ({
  edit: latest,
  tasks: [task],
  blocks: [],
  commitments: [],
  now: NOW,
  ...overrides,
});

describe("undoEdit: undo the latest direct edit", () => {
  it("has nothing to undo without an edit or after the latest one was undone", () => {
    expect(undoEdit(input(undefined))).toEqual({ kind: "nothing-to-undo" });
    const undone = edit([{ target: "task", before: task, after: renamed }], "undone");
    expect(undoEdit(input(undone))).toEqual({ kind: "nothing-to-undo" });
  });

  it("restores a task as it was, on top of its current version, and marks the edit undone", () => {
    const latest = edit([{ target: "task", before: task, after: renamed }]);
    expect(undoEdit(input(latest, { tasks: [renamed] }))).toEqual({
      kind: "undo",
      writes: [{ target: "task", save: { ...task, version: 4 } }],
      edit: { ...latest, status: "undone" },
    });
  });

  it("moves a block back to its old time", () => {
    const latest = edit([{ target: "time-block", before: block, after: moved }]);
    expect(undoEdit(input(latest, { blocks: [moved] }))).toMatchObject({
      kind: "undo",
      writes: [{ target: "time-block", save: { ...block, version: 3 } }],
    });
  });

  it("brings back a removed block as a new record, and removes a created one", () => {
    expect(undoEdit(input(edit([{ target: "time-block", before: block }])))).toMatchObject({
      kind: "undo",
      writes: [{ target: "time-block", save: { ...block, version: 0 } }],
    });
    expect(undoEdit(input(edit([{ target: "time-block", after: moved }]), { blocks: [moved] }))).toMatchObject({
      kind: "undo",
      writes: [{ target: "time-block", remove: moved.id }],
    });
  });

  it("refuses when a record changed after the edit, so a later change is never overwritten", () => {
    const changedSince = { kind: "conflict", conflict: { reason: "changed-since" } };
    const taskEdit = edit([{ target: "task", before: task, after: renamed }]);
    expect(undoEdit(input(taskEdit, { tasks: [{ ...renamed, version: 5, title: "Newer" }] }))).toEqual(changedSince);
    expect(undoEdit(input(taskEdit, { tasks: [] }))).toEqual(changedSince);
    const removal = edit([{ target: "time-block", before: block }]);
    expect(undoEdit(input(removal, { blocks: [{ ...block, version: 1 }] }))).toEqual(changedSince);
  });

  it("refuses to put a block back on a time that is now taken or has ended", () => {
    const lecture: FixedCommitment = { ...block, id: "lecture", version: 1, title: "Office hours" };
    const latest = edit([{ target: "time-block", before: block, after: moved }]);
    expect(undoEdit(input(latest, { blocks: [moved], commitments: [lecture] }))).toEqual({
      kind: "conflict",
      conflict: { reason: "block-time", conflict: { reason: "overlaps-commitment", other: lecture } },
    });
    expect(undoEdit(input(latest, { blocks: [moved], now: "2026-12-04T19:00:00Z" }))).toEqual({
      kind: "conflict",
      conflict: { reason: "block-time", conflict: { reason: "in-the-past" } },
    });
  });

  it("puts back a block that had started and has not ended, since the user moved it from there (#107)", () => {
    const latest = edit([{ target: "time-block", before: block, after: moved }]);
    expect(undoEdit(input(latest, { blocks: [moved], now: "2026-12-04T18:00:00Z" }))).toMatchObject({
      kind: "undo",
      writes: [{ target: "time-block", save: { ...block, version: 3 } }],
    });
  });

  it("refuses to bring back an earlier deadline that a block now ends after", () => {
    const later = { ...task, version: 4, deadline: { at: "2026-12-08T07:59:00Z", source: "external" as const } };
    const lateBlock = { ...block, start: "2026-12-07T17:00:00Z", end: "2026-12-07T19:00:00Z" };
    const latest = edit([{ target: "task", before: task, after: later }]);
    expect(undoEdit(input(latest, { tasks: [later], blocks: [lateBlock] }))).toEqual({
      kind: "conflict",
      conflict: { reason: "task-deadline", conflict: { reason: "blocks-after-deadline", block: lateBlock } },
    });
  });
});
