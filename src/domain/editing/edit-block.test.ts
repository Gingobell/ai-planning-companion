import { describe, expect, it } from "vitest";
import { editBlock, type EditBlockInput } from "@/domain/editing/edit-block";
import type { FixedCommitment, Task, TimeBlock } from "@/domain/records";

const NOW = "2026-12-04T16:00:00Z";

const task: Task = {
  id: "task-1",
  userId: "user-1",
  version: 3,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-06T07:59:00Z", source: "external" },
  priority: "medium",
  estimatedMinutes: 120,
  estimateSource: "user",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
};

const block: TimeBlock = {
  id: "task-1:block",
  userId: "user-1",
  version: 2,
  taskId: "task-1",
  start: "2026-12-04T17:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

const otherBlock: TimeBlock = {
  ...block,
  id: "task-2:block",
  taskId: "task-2",
  start: "2026-12-05T17:00:00Z",
  end: "2026-12-05T18:00:00Z",
  status: "proposed",
};

const lecture: FixedCommitment = {
  id: "lecture",
  userId: "user-1",
  version: 1,
  title: "CS6983 lecture",
  start: "2026-12-05T21:00:00Z",
  end: "2026-12-05T23:00:00Z",
};

const input = (change: EditBlockInput["change"], overrides: Partial<EditBlockInput> = {}): EditBlockInput => ({
  block,
  change,
  task,
  blocks: [block, otherBlock],
  commitments: [lecture],
  now: NOW,
  ...overrides,
});

const move = (start: string, end: string) => input({ kind: "move", start, end });

describe("editBlock: moving or removing one time block", () => {
  it("moves a block to a free time and keeps its id, task, status and version", () => {
    expect(editBlock(move("2026-12-05T19:00:00Z", "2026-12-05T21:00:00Z"))).toEqual({
      kind: "moved",
      block: { ...block, start: "2026-12-05T19:00:00Z", end: "2026-12-05T21:00:00Z" },
    });
  });

  it("returns only the block, so the task and its deadline are never changed", () => {
    const result = editBlock(move("2026-12-05T19:00:00Z", "2026-12-05T21:00:00Z"));
    expect(Object.keys(result).sort()).toEqual(["block", "kind"]);
    expect(task.deadline).toEqual({ at: "2026-12-06T07:59:00Z", source: "external" });
  });

  it("allows touching edges and the block's own old time", () => {
    expect(editBlock(move("2026-12-05T18:00:00Z", "2026-12-05T21:00:00Z"))).toMatchObject({ kind: "moved" });
    expect(editBlock(move("2026-12-04T18:00:00Z", "2026-12-04T20:00:00Z"))).toMatchObject({ kind: "moved" });
  });

  it("removes a block", () => {
    expect(editBlock(input({ kind: "remove" }))).toEqual({ kind: "removed", block });
  });

  it("reports no change when the times are the same instants", () => {
    expect(editBlock(move("2026-12-04T17:00:00.000Z", "2026-12-04T19:00:00Z"))).toEqual({ kind: "unchanged" });
  });

  it("refuses an end that is not after the start", () => {
    const conflict = { kind: "conflict", conflict: { reason: "end-not-after-start" } };
    expect(editBlock(move("2026-12-05T19:00:00Z", "2026-12-05T19:00:00Z"))).toEqual(conflict);
    expect(editBlock(move("2026-12-05T19:00:00Z", "2026-12-05T18:00:00Z"))).toEqual(conflict);
  });

  it("refuses a start in the past", () => {
    expect(editBlock(move("2026-12-04T15:00:00Z", "2026-12-04T17:00:00Z"))).toEqual({
      kind: "conflict",
      conflict: { reason: "in-the-past" },
    });
  });

  it("refuses a block that ends after its task's deadline, without moving the deadline", () => {
    expect(editBlock(move("2026-12-06T07:00:00Z", "2026-12-06T09:00:00Z"))).toEqual({
      kind: "conflict",
      conflict: { reason: "after-deadline", deadline: "2026-12-06T07:59:00Z" },
    });
  });

  it("refuses an overlap with another block, even a proposed one, and names it", () => {
    expect(editBlock(move("2026-12-05T17:30:00Z", "2026-12-05T19:00:00Z"))).toEqual({
      kind: "conflict",
      conflict: { reason: "overlaps-block", other: otherBlock },
    });
  });

  it("refuses an overlap with a fixed commitment and names it", () => {
    expect(editBlock(move("2026-12-05T20:00:00Z", "2026-12-05T21:30:00Z"))).toEqual({
      kind: "conflict",
      conflict: { reason: "overlaps-commitment", other: lecture },
    });
  });
});
