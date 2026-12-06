import { beforeEach, describe, expect, it } from "vitest";
import type { FixedCommitment, Goal, Task, TimeBlock, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import {
  confirmProposal,
  declineProposal,
  editBlockTime,
  editTaskDetails,
  proposeChanges,
  undoLastEdit,
  type EditContext,
} from "@/server/editing/apply";

const USER = "user-1";
// 08:00 on Friday, December 4, 2026 in Los Angeles.
const NOW = "2026-12-04T16:00:00Z";

const settings: User = {
  id: USER,
  version: 0,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: [],
};

const task: Task = {
  id: "task-1",
  userId: USER,
  version: 0,
  title: "Lab 5 for CS6983",
  category: "School",
  deadline: { at: "2026-12-06T07:59:00Z", source: "external" },
  priority: "medium",
  status: "not-started",
  remindersEnabled: true,
  acceptance: "accepted",
};

// Friday 9:00 to 11:00 AM in Los Angeles.
const block: TimeBlock = {
  id: "task-1:block",
  userId: USER,
  version: 0,
  taskId: "task-1",
  start: "2026-12-04T17:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

// Saturday 1:00 to 3:00 PM in Los Angeles.
const lecture: FixedCommitment = {
  id: "lecture",
  userId: USER,
  version: 0,
  title: "CS6983 lecture",
  start: "2026-12-05T21:00:00Z",
  end: "2026-12-05T23:00:00Z",
};

const goal: Goal = {
  id: "goal-1",
  userId: USER,
  version: 0,
  title: "Pass CS6983",
  category: "School",
  horizon: "short",
  status: "active",
};

const saturdayMorning = { kind: "move" as const, start: "2026-12-05T17:00:00Z", end: "2026-12-05T19:00:00Z" };

let repos: ScopedRepositories;
let context: EditContext;

beforeEach(async () => {
  const store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  let next = 0;
  context = { repos, userId: USER, now: NOW, newId: () => `edit-${++next}` };
  await repos.user.save(settings);
  await repos.tasks.save(task);
  await repos.timeBlocks.save(block);
  await repos.fixedCommitments.save(lecture);
  await repos.goals.save(goal);
});

describe("editBlockTime: a direct edit of one block", () => {
  it("moves the block at once, returns what changed and keeps the task as it was", async () => {
    const result = await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning });
    const moved = { ...block, version: 2, start: saturdayMorning.start, end: saturdayMorning.end };
    expect(result).toEqual({
      status: "saved",
      changes: [{ target: "time-block", before: { ...block, version: 1 }, after: moved }],
    });
    expect(await repos.timeBlocks.get(block.id)).toEqual(moved);
    expect(await repos.tasks.get(task.id)).toEqual({ ...task, version: 1 });
    expect(await repos.planEdits.list()).toEqual([
      {
        id: "edit-1",
        userId: USER,
        version: 1,
        changes: result.status === "saved" ? result.changes : [],
        madeAt: NOW,
        status: "applied",
      },
    ]);
  });

  it("refuses an edit made on an older version, so a newer change is never overwritten", async () => {
    await repos.timeBlocks.save({ ...block, version: 1, end: "2026-12-04T18:00:00Z" });
    expect(await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning })).toEqual({
      status: "error",
      error: "This was changed since you opened it. Reload to see the latest version and try again.",
    });
    expect(await repos.planEdits.list()).toEqual([]);
  });

  it("explains a conflict and saves nothing", async () => {
    const result = await editBlockTime(context, {
      blockId: block.id,
      version: 1,
      change: { kind: "move", start: "2026-12-05T20:00:00Z", end: "2026-12-05T22:00:00Z" },
    });
    expect(result).toMatchObject({ status: "error" });
    expect(result.status === "error" && result.error).toMatch(
      /^That time overlaps "CS6983 lecture", Sat, Dec 5, 1:00\sPM/u,
    );
    expect(await repos.timeBlocks.get(block.id)).toEqual({ ...block, version: 1 });
    expect(await repos.planEdits.list()).toEqual([]);
  });

  it("says why a block cannot end after the deadline, which stays as it is", async () => {
    const result = await editBlockTime(context, {
      blockId: block.id,
      version: 1,
      change: { kind: "move", start: "2026-12-06T07:00:00Z", end: "2026-12-06T09:00:00Z" },
    });
    expect(result.status === "error" && result.error).toMatch(
      /after the deadline, Sat, Dec 5, 11:59\sPM\. Moving a block never changes the deadline\./u,
    );
  });

  it("treats a block that does not exist for this user as missing", async () => {
    expect(
      await editBlockTime(context, { blockId: "someone-else:block", version: 1, change: { kind: "remove" } }),
    ).toEqual({
      status: "error",
      error: "This item no longer exists. Reload to see the latest plan.",
    });
  });

  it("reverts the block when the undo record cannot be saved, so nothing is half saved", async () => {
    const failing: EditContext = {
      ...context,
      repos: { ...repos, planEdits: { ...repos.planEdits, save: async () => ({ kind: "not-found" }) } },
    };
    expect(await editBlockTime(failing, { blockId: block.id, version: 1, change: saturdayMorning })).toEqual({
      status: "error",
      error: "Not saved, please try again.",
    });
    expect(await repos.timeBlocks.get(block.id)).toMatchObject({ start: block.start, end: block.end });
  });

  it("does not remove a block that another page changed after this edit read it", async () => {
    const racing: EditContext = {
      ...context,
      repos: {
        ...repos,
        timeBlocks: {
          ...repos.timeBlocks,
          get: async (id) => {
            const read = await repos.timeBlocks.get(id);
            await repos.timeBlocks.save({ ...block, version: 1, end: "2026-12-04T18:00:00Z" });
            return read;
          },
        },
      },
    };
    expect(await editBlockTime(racing, { blockId: block.id, version: 1, change: { kind: "remove" } })).toEqual({
      status: "error",
      error: "Not saved, please try again.",
    });
    expect(await repos.timeBlocks.get(block.id)).toMatchObject({ version: 2, end: "2026-12-04T18:00:00Z" });
    expect(await repos.planEdits.list()).toEqual([]);
  });

  it("moves the block's reminder with it", async () => {
    await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning });
    const reminders = await repos.reminders.list();
    expect(reminders.filter((r) => r.kind === "task" && r.status === "pending").map((r) => r.scheduledFor)).toEqual([
      saturdayMorning.start,
    ]);
  });
});

describe("editTaskDetails: a direct edit of one task", () => {
  it("saves the change and returns it", async () => {
    const result = await editTaskDetails(context, {
      taskId: task.id,
      version: 1,
      change: { title: "Lab 5 report", goalId: "goal-1" },
    });
    const after = { ...task, version: 2, title: "Lab 5 report", goalId: "goal-1" };
    expect(result).toEqual({ status: "saved", changes: [{ target: "task", before: { ...task, version: 1 }, after }] });
    expect(await repos.tasks.get(task.id)).toEqual(after);
  });

  it("explains why the deadline cannot move before a block", async () => {
    const result = await editTaskDetails(context, {
      taskId: task.id,
      version: 1,
      change: { deadline: "2026-12-04T18:00:00Z" },
    });
    expect(result.status === "error" && result.error).toMatch(
      /^"Lab 5 for CS6983" has a block that ends after that, Fri, Dec 4, 9:00\sAM to 11:00\sAM\./u,
    );
  });
});

describe("undoLastEdit", () => {
  it("undoes the latest edit once", async () => {
    await editBlockTime(context, { blockId: block.id, version: 1, change: { kind: "remove" } });
    expect(await repos.timeBlocks.get(block.id)).toBeUndefined();
    expect(await undoLastEdit(context)).toMatchObject({ status: "saved" });
    expect(await repos.timeBlocks.get(block.id)).toMatchObject({ start: block.start, end: block.end });
    expect(await undoLastEdit(context)).toEqual({ status: "error", error: "There is nothing to undo." });
  });

  it("undoes only the latest of several edits", async () => {
    await editTaskDetails(context, { taskId: task.id, version: 1, change: { title: "Lab 5 report" } });
    await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning });
    await undoLastEdit(context);
    expect(await repos.timeBlocks.get(block.id)).toMatchObject({ start: block.start });
    expect(await repos.tasks.get(task.id)).toMatchObject({ title: "Lab 5 report" });
  });

  it("keeps only the latest edit, since no other can be undone", async () => {
    await editTaskDetails(context, { taskId: task.id, version: 1, change: { title: "Lab 5 report" } });
    await editTaskDetails(context, { taskId: task.id, version: 2, change: { title: "Lab 5 final report" } });
    await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning });
    expect((await repos.planEdits.list()).map((edit) => edit.id)).toEqual(["edit-3"]);
  });

  it("refuses when the record changed after the edit", async () => {
    await editTaskDetails(context, { taskId: task.id, version: 1, change: { title: "Lab 5 report" } });
    await repos.tasks.save({ ...task, version: 2, title: "Lab 5 report", status: "in-progress" });
    expect(await undoLastEdit(context)).toEqual({
      status: "error",
      error: "This can't be undone because it was changed again afterwards.",
    });
    expect(await repos.tasks.get(task.id)).toMatchObject({ title: "Lab 5 report", status: "in-progress" });
  });
});

describe("chat changes that wait for confirmation (#17)", () => {
  // Friday 1:00 to 3:00 PM in Los Angeles.
  const second: TimeBlock = {
    ...block,
    id: "task-1:block-2",
    start: "2026-12-04T21:00:00Z",
    end: "2026-12-04T23:00:00Z",
  };

  async function stored(id: string): Promise<TimeBlock> {
    const record = await repos.timeBlocks.get(id);
    if (record === undefined) throw new Error(`missing block ${id}`);
    return record;
  }

  async function proposeMoveAndRemove() {
    await repos.timeBlocks.save(second);
    const first = await stored(block.id);
    const other = await stored(second.id);
    return proposeChanges(context, [
      {
        target: "time-block",
        before: first,
        after: { ...first, start: saturdayMorning.start, end: saturdayMorning.end },
      },
      { target: "time-block", before: other },
    ]);
  }

  it("saves a proposed list without changing the plan", async () => {
    expect(await proposeMoveAndRemove()).toEqual({ status: "saved", changes: [] });
    expect(await stored(block.id)).toMatchObject({ start: block.start, end: block.end });
    expect(await stored(second.id)).toMatchObject({ start: second.start });
    expect(await repos.planEdits.get("edit-1")).toMatchObject({ status: "proposed" });
  });

  it("applies every listed change on confirm, and undoes them as one edit", async () => {
    await proposeMoveAndRemove();
    const confirmed = await confirmProposal(context, "edit-1");
    expect(confirmed.status === "saved" && confirmed.changes).toHaveLength(2);
    expect(await stored(block.id)).toMatchObject({ start: saturdayMorning.start, end: saturdayMorning.end });
    expect(await repos.timeBlocks.get(second.id)).toBeUndefined();
    expect((await repos.planEdits.list()).map((edit) => [edit.id, edit.status])).toEqual([["edit-2", "applied"]]);

    expect(await undoLastEdit(context)).toMatchObject({ status: "saved" });
    expect(await stored(block.id)).toMatchObject({ start: block.start, end: block.end });
    expect(await stored(second.id)).toMatchObject({ start: second.start, end: second.end });
  });

  it("refuses to confirm when a record changed since the list was made, and saves nothing", async () => {
    await proposeMoveAndRemove();
    const changed = await stored(block.id);
    await repos.timeBlocks.save({ ...changed, end: "2026-12-04T18:00:00Z" });
    const result = await confirmProposal(context, "edit-1");
    expect(result).toMatchObject({ status: "error" });
    expect(await stored(block.id)).toMatchObject({ start: block.start, end: "2026-12-04T18:00:00Z" });
    expect(await repos.timeBlocks.get(second.id)).toBeDefined();
    expect(await repos.planEdits.get("edit-1")).toBeUndefined();
  });

  it("drops the list on decline and changes nothing", async () => {
    await proposeMoveAndRemove();
    expect(await declineProposal(context, "edit-1")).toBe(true);
    expect(await repos.planEdits.list()).toEqual([]);
    expect(await stored(block.id)).toMatchObject({ start: block.start, end: block.end });
    expect(await confirmProposal(context, "edit-1")).toMatchObject({ status: "error" });
  });

  it("never undoes a proposed list, only the latest applied edit", async () => {
    await editBlockTime(context, { blockId: block.id, version: 1, change: saturdayMorning });
    const moved = await stored(block.id);
    await proposeChanges(context, [{ target: "time-block", before: moved }]);
    expect(await undoLastEdit(context)).toMatchObject({ status: "saved" });
    expect(await stored(block.id)).toMatchObject({ start: block.start, end: block.end });
  });
});
