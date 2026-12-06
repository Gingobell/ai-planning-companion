import { describe, expect, it } from "vitest";
import { editTask, type EditTaskInput } from "@/domain/editing/edit-task";
import type { Goal, Task, TimeBlock } from "@/domain/records";

const NOW = "2026-12-04T16:00:00Z";

const task: Task = {
  id: "task-1",
  userId: "user-1",
  version: 3,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-06T07:59:00Z", source: "agreed" },
  priority: "medium",
  estimatedMinutes: 120,
  estimateSource: "assistant",
  status: "in-progress",
  remindersEnabled: true,
  acceptance: "accepted",
};

const without = (record: Task, ...fields: (keyof Task)[]): Task =>
  Object.fromEntries(Object.entries(record).filter(([key]) => !fields.includes(key as keyof Task))) as Task;

const taskWithoutDeadline = without(task, "deadline");

const block: TimeBlock = {
  id: "task-1:block",
  userId: "user-1",
  version: 2,
  taskId: "task-1",
  start: "2026-12-05T17:00:00Z",
  end: "2026-12-05T19:00:00Z",
  status: "accepted",
};

const otherTaskBlock: TimeBlock = { ...block, id: "task-2:block", taskId: "task-2", end: "2026-12-09T19:00:00Z" };

const goal: Goal = {
  id: "goal-1",
  userId: "user-1",
  version: 1,
  title: "Pass CS6983",
  category: "School",
  horizon: "short",
  status: "active",
};

const input = (change: EditTaskInput["change"], overrides: Partial<EditTaskInput> = {}): EditTaskInput => ({
  task,
  change,
  blocks: [block, otherTaskBlock],
  goals: [goal],
  now: NOW,
  ...overrides,
});

const conflict = (reason: string, extra: object = {}) => ({ kind: "conflict", conflict: { reason, ...extra } });

describe("editTask: one direct edit of a task", () => {
  it("changes the title, category and priority, trimming text and keeping everything else", () => {
    expect(editTask(input({ title: "  Lab 5 report ", category: "Course", priority: "high" }))).toEqual({
      kind: "edited",
      task: { ...task, title: "Lab 5 report", category: "Course", priority: "high" },
    });
  });

  it("saves an estimate as the user's own and clears it with null", () => {
    expect(editTask(input({ estimatedMinutes: 90 }))).toEqual({
      kind: "edited",
      task: { ...task, estimatedMinutes: 90, estimateSource: "user" },
    });
    expect(editTask(input({ estimatedMinutes: null }))).toEqual({
      kind: "edited",
      task: without(task, "estimatedMinutes", "estimateSource"),
    });
  });

  it("moves the deadline later and keeps how it was set", () => {
    expect(editTask(input({ deadline: "2026-12-08T07:59:00Z" }))).toEqual({
      kind: "edited",
      task: { ...task, deadline: { at: "2026-12-08T07:59:00Z", source: "agreed" } },
    });
  });

  it("marks a new deadline from the user as external", () => {
    expect(editTask(input({ deadline: "2026-12-08T07:59:00Z" }, { task: taskWithoutDeadline, blocks: [] }))).toEqual({
      kind: "edited",
      task: { ...task, deadline: { at: "2026-12-08T07:59:00Z", source: "external" } },
    });
  });

  it("removes the deadline when the task has no blocks", () => {
    expect(editTask(input({ deadline: null }, { blocks: [otherTaskBlock] }))).toEqual({
      kind: "edited",
      task: taskWithoutDeadline,
    });
  });

  it("links the task to an existing goal and unlinks it with null", () => {
    const linked = { ...task, goalId: "goal-1" };
    expect(editTask(input({ goalId: "goal-1" }))).toEqual({ kind: "edited", task: linked });
    expect(editTask(input({ goalId: null }, { task: linked }))).toEqual({ kind: "edited", task });
  });

  it("reports no change when nothing differs", () => {
    expect(editTask(input({ title: "Lab 5 for CS6983", deadline: "2026-12-06T07:59:00.000Z" }))).toEqual({
      kind: "unchanged",
    });
    expect(editTask(input({}))).toEqual({ kind: "unchanged" });
  });

  it("refuses an empty title or category", () => {
    expect(editTask(input({ title: "   " }))).toEqual(conflict("empty-title"));
    expect(editTask(input({ category: "" }))).toEqual(conflict("empty-category"));
  });

  it("refuses an estimate that is not a whole number of minutes from 1 to 1440", () => {
    for (const minutes of [0, -30, 1.5, 1441]) {
      expect(editTask(input({ estimatedMinutes: minutes }))).toEqual(conflict("bad-estimate"));
    }
  });

  it("refuses a deadline in the past", () => {
    expect(editTask(input({ deadline: "2026-12-04T15:00:00Z" }))).toEqual(conflict("deadline-in-past"));
  });

  it("refuses a deadline before the end of one of the task's blocks, naming the block", () => {
    expect(editTask(input({ deadline: "2026-12-05T18:00:00Z" }))).toEqual(conflict("blocks-after-deadline", { block }));
  });

  it("refuses to remove the deadline while the task has blocks", () => {
    expect(editTask(input({ deadline: null }))).toEqual(conflict("blocks-need-deadline"));
  });

  it("refuses a goal that does not exist", () => {
    expect(editTask(input({ goalId: "goal-of-someone-else" }))).toEqual(conflict("unknown-goal"));
  });
});
