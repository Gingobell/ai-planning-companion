import { describe, expect, it } from "vitest";
import { checkPlannedChanges, planChatChanges, type ChatChange } from "@/domain/editing/chat-changes";
import type { FixedCommitment, Task, TimeBlock } from "@/domain/records";

const USER = "user-1";
// 08:00 on Friday, December 4, 2026 in Los Angeles.
const NOW = "2026-12-04T16:00:00Z";

const task: Task = {
  id: "task-1",
  userId: USER,
  version: 1,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-07T07:59:00Z", source: "external" },
  priority: "medium",
  status: "not-started",
  remindersEnabled: true,
  acceptance: "accepted",
};

const block = (id: string, start: string, end: string): TimeBlock => ({
  id,
  userId: USER,
  version: 1,
  taskId: task.id,
  start,
  end,
  status: "accepted",
});

// Friday 9:00 to 11:00 AM and Friday 1:00 to 3:00 PM in Los Angeles.
const morning = block("block-a", "2026-12-04T17:00:00Z", "2026-12-04T19:00:00Z");
const afternoon = block("block-b", "2026-12-04T21:00:00Z", "2026-12-04T23:00:00Z");

// Saturday 1:00 to 3:00 PM in Los Angeles.
const lecture: FixedCommitment = {
  id: "lecture",
  userId: USER,
  version: 1,
  title: "CS6983 lecture",
  start: "2026-12-05T21:00:00Z",
  end: "2026-12-05T23:00:00Z",
};

const plan = { tasks: [task], blocks: [morning, afternoon], commitments: [lecture], goals: [], now: NOW };

// Saturday 9:00 to 11:00 AM in Los Angeles.
const saturdayMorning = { start: "2026-12-05T17:00:00Z", end: "2026-12-05T19:00:00Z" };

const move = (blockId: string, times: { start: string; end: string }, statedByUser = true): ChatChange => ({
  kind: "move-block",
  blockId,
  ...times,
  statedByUser,
});

describe("planChatChanges: changes the user asks for in chat", () => {
  it("applies one stated move at once, through the same rules as a direct edit", () => {
    const result = planChatChanges({ ...plan, changes: [move(morning.id, saturdayMorning)] });
    expect(result).toEqual({
      planned: [{ target: "time-block", before: morning, after: { ...morning, ...saturdayMorning } }],
      refused: [],
      needsConfirmation: false,
    });
  });

  it("asks for confirmation when the changes touch more than one block", () => {
    const result = planChatChanges({
      ...plan,
      changes: [move(morning.id, saturdayMorning), { kind: "remove-block", blockId: afternoon.id, statedByUser: true }],
    });
    expect(result.planned).toEqual([
      { target: "time-block", before: morning, after: { ...morning, ...saturdayMorning } },
      { target: "time-block", before: afternoon },
    ]);
    expect(result.needsConfirmation).toBe(true);
  });

  it("asks for confirmation when the assistant chose the new time", () => {
    const result = planChatChanges({ ...plan, changes: [move(morning.id, saturdayMorning, false)] });
    expect(result.planned).toHaveLength(1);
    expect(result.needsConfirmation).toBe(true);
  });

  it("refuses a move onto a fixed commitment or into the past, with the reason, and keeps the rest", () => {
    const result = planChatChanges({
      ...plan,
      changes: [
        move(morning.id, { start: lecture.start, end: lecture.end }),
        move(afternoon.id, { start: "2026-12-04T15:00:00Z", end: "2026-12-04T16:30:00Z" }),
      ],
    });
    expect(result.planned).toEqual([]);
    expect(result.refused).toEqual([
      { target: "time-block", block: morning, conflict: { reason: "overlaps-commitment", other: lecture } },
      { target: "time-block", block: afternoon, conflict: { reason: "in-the-past" } },
    ]);
  });

  it("lets two blocks swap times, since they are checked after every change is made", () => {
    const result = planChatChanges({
      ...plan,
      changes: [
        move(morning.id, { start: afternoon.start, end: afternoon.end }),
        move(afternoon.id, { start: morning.start, end: morning.end }),
      ],
    });
    expect(result.refused).toEqual([]);
    expect(result.planned.map((change) => change.after)).toEqual([
      { ...morning, start: afternoon.start, end: afternoon.end },
      { ...afternoon, start: morning.start, end: morning.end },
    ]);
  });

  it("applies one stated task edit at once and never moves its blocks", () => {
    const deadline = "2026-12-08T07:59:00Z";
    const result = planChatChanges({
      ...plan,
      changes: [{ kind: "edit-task", taskId: task.id, change: { deadline }, statedByUser: true }],
    });
    expect(result).toEqual({
      planned: [{ target: "task", before: task, after: { ...task, deadline: { at: deadline, source: "external" } } }],
      refused: [],
      needsConfirmation: false,
    });
  });

  it("refuses a deadline earlier than the end of one of the task's blocks", () => {
    const result = planChatChanges({
      ...plan,
      changes: [
        { kind: "edit-task", taskId: task.id, change: { deadline: "2026-12-04T20:00:00Z" }, statedByUser: true },
      ],
    });
    expect(result.planned).toEqual([]);
    expect(result.refused).toEqual([
      { target: "task", task, conflict: { reason: "blocks-after-deadline", block: afternoon } },
    ]);
  });

  it("skips a change to a record that does not exist or would not change", () => {
    const result = planChatChanges({
      ...plan,
      changes: [move("missing", saturdayMorning), move(morning.id, { start: morning.start, end: morning.end })],
    });
    expect(result).toEqual({ planned: [], refused: [], needsConfirmation: false });
  });
});

describe("checkPlannedChanges: a listed change re-checked before it is applied", () => {
  const planned = planChatChanges({ ...plan, changes: [move(morning.id, saturdayMorning)] }).planned;

  it("finds nothing wrong while the plan is as it was", () => {
    expect(checkPlannedChanges(planned, plan)).toBeUndefined();
  });

  it("refuses when a record changed since the list was made", () => {
    const changed = { ...morning, version: 2 };
    expect(checkPlannedChanges(planned, { ...plan, blocks: [changed, afternoon] })).toEqual({
      reason: "changed-since",
    });
  });

  it("refuses when the new time has been taken meanwhile", () => {
    const other = { ...block("block-c", saturdayMorning.start, saturdayMorning.end) };
    expect(checkPlannedChanges(planned, { ...plan, blocks: [morning, afternoon, other] })).toEqual({
      reason: "block-time",
      conflict: { reason: "overlaps-block", other },
    });
  });
});
