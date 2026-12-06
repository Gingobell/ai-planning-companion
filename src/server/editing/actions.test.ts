import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task, TimeBlock } from "@/domain/records";
import type { CurrentUser } from "@/server/current-user";
import { ALICE, BOB, createIntegrationDb } from "@/server/testing/integration-db";

// Integration tests for the direct-editing server actions (#25): the real actions, input checks and apply rules
// over a PGlite database. Only the session and Next.js's page refresh are stand-ins.
const session = vi.hoisted(() => ({ current: undefined as CurrentUser | undefined, refreshes: 0 }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => session.current }));
vi.mock("next/cache", () => ({
  refresh: () => {
    session.refreshes += 1;
  },
}));

const { editTaskAction, moveBlockAction, removeBlockAction, undoLastEditAction } =
  await import("@/server/editing/actions");

// 08:00 on Friday, December 4, 2026 in Los Angeles; the actions read the clock.
const NOW = "2026-12-04T16:00:00Z";

const task: Task = {
  id: "task-1",
  userId: ALICE,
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
  userId: ALICE,
  version: 0,
  taskId: "task-1",
  start: "2026-12-04T17:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

// Saturday 9:00 to 11:00 AM in Los Angeles.
const saturdayMorning = { start: "2026-12-05T17:00:00Z", end: "2026-12-05T19:00:00Z" };

const db = await createIntegrationDb();
const alice = db.as(ALICE);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

beforeEach(async () => {
  await db.reset();
  await alice.repos.tasks.save(task);
  await alice.repos.timeBlocks.save(block);
  session.current = alice;
  session.refreshes = 0;
});

afterEach(() => {
  session.current = undefined;
});

afterAll(async () => {
  vi.useRealTimers();
  await db.close();
});

const savedBlock = () => alice.repos.timeBlocks.get(block.id);

describe("moveBlockAction", () => {
  it("moves the signed-in user's block, saves an undo record and refreshes the page", async () => {
    const outcome = await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning });

    expect(outcome).toMatchObject({ status: "saved" });
    expect(await savedBlock()).toMatchObject(saturdayMorning);
    expect(await alice.repos.planEdits.list()).toHaveLength(1);
    expect(session.refreshes).toBe(1);
  });

  it("rejects a request when no one is signed in, and changes nothing", async () => {
    session.current = undefined;

    expect(await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning })).toEqual({
      status: "error",
      error: "Please sign in again.",
    });
    expect(await savedBlock()).toMatchObject({ start: block.start, end: block.end });
  });

  it("rejects input that is not a time range before reading the session", async () => {
    session.current = undefined;

    const outcome = await moveBlockAction({ blockId: block.id, version: 1, start: "Saturday", end: "later" });

    expect(outcome.status).toBe("error");
    expect(outcome.status === "error" && outcome.error).not.toBe("Please sign in again.");
    expect(await savedBlock()).toMatchObject({ start: block.start, end: block.end });
  });

  it("refuses an edit made on an older version, so a newer change in the database is never overwritten", async () => {
    await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning });

    const stale = await moveBlockAction({
      blockId: block.id,
      version: 1,
      start: "2026-12-05T20:00:00Z",
      end: "2026-12-05T22:00:00Z",
    });

    expect(stale.status).toBe("error");
    expect(await savedBlock()).toMatchObject(saturdayMorning);
  });
});

describe("removeBlockAction", () => {
  it("removes the block from the database", async () => {
    expect(await removeBlockAction({ blockId: block.id, version: 1 })).toMatchObject({ status: "saved" });
    expect(await savedBlock()).toBeUndefined();
  });

  it("rejects an invalid block id and keeps the block", async () => {
    expect((await removeBlockAction({ blockId: "", version: 1 })).status).toBe("error");
    expect(await savedBlock()).toBeDefined();
  });
});

describe("editTaskAction", () => {
  it("saves a changed title and priority", async () => {
    const outcome = await editTaskAction({
      taskId: task.id,
      version: 1,
      change: { title: "Lab 5, part 2", priority: "high" },
    });

    expect(outcome).toMatchObject({ status: "saved" });
    expect(await alice.repos.tasks.get(task.id)).toMatchObject({ title: "Lab 5, part 2", priority: "high" });
  });

  it("refuses a deadline before the task's block and keeps the old deadline", async () => {
    const outcome = await editTaskAction({ taskId: task.id, version: 1, change: { deadline: "2026-12-04T18:00:00Z" } });

    expect(outcome.status).toBe("error");
    expect((await alice.repos.tasks.get(task.id))?.deadline).toEqual(task.deadline);
  });
});

describe("undoLastEditAction", () => {
  it("puts the last edit back in the database", async () => {
    await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning });

    expect(await undoLastEditAction()).toMatchObject({ status: "saved" });
    expect(await savedBlock()).toMatchObject({ start: block.start, end: block.end });
  });

  it("says there is nothing to undo when there was no edit", async () => {
    expect(await undoLastEditAction()).toEqual({ status: "error", error: "There is nothing to undo." });
  });
});

describe("editing actions: ownership and all-or-nothing saves", () => {
  it("never lets another signed-in user move, remove, edit or undo Alice's records", async () => {
    await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning });
    session.current = db.as(BOB);

    const moved = await moveBlockAction({ blockId: block.id, version: 2, start: block.start, end: block.end });
    const removed = await removeBlockAction({ blockId: block.id, version: 2 });
    const edited = await editTaskAction({ taskId: task.id, version: 1, change: { title: "Taken over" } });
    const undone = await undoLastEditAction();

    for (const outcome of [moved, removed, edited, undone]) expect(outcome.status).toBe("error");
    expect(await savedBlock()).toMatchObject(saturdayMorning);
    expect((await alice.repos.tasks.get(task.id))?.title).toBe(task.title);
    expect(await alice.repos.planEdits.list()).toHaveLength(1);
  });

  it("keeps the block where it was when the undo record cannot be saved", async () => {
    session.current = {
      ...alice,
      repos: { ...alice.repos, planEdits: { ...alice.repos.planEdits, save: async () => ({ kind: "not-found" }) } },
    };

    expect(await moveBlockAction({ blockId: block.id, version: 1, ...saturdayMorning })).toEqual({
      status: "error",
      error: "Not saved, please try again.",
    });
    expect(await savedBlock()).toMatchObject({ start: block.start, end: block.end });
    expect(await alice.repos.planEdits.list()).toEqual([]);
  });
});
