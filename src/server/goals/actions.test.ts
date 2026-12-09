import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Goal, Task, TimeBlock } from "@/domain/records";
import type { CurrentUser } from "@/server/current-user";
import { ALICE, BOB, createIntegrationDb } from "@/server/testing/integration-db";

// Integration tests for the goals page actions (#25): the real actions, input checks, progress and step rules
// over a PGlite database. Only the session and Next.js's page refresh are stand-ins.
const session = vi.hoisted(() => ({ current: undefined as CurrentUser | undefined, refreshes: 0 }));
vi.mock("@/server/session", () => ({ getCurrentUser: async () => session.current }));
vi.mock("next/cache", () => ({
  refresh: () => {
    session.refreshes += 1;
  },
}));

const { acceptStepAction, confirmGoalAction, correctStepAction, rejectStepAction, reportStepAction } =
  await import("@/server/goals/actions");

// 08:00 on Friday, December 4, 2026 in Los Angeles; the actions read the clock.
const NOW = "2026-12-04T16:00:00Z";
const INVALID = "Something went wrong. Please reload the page and try again.";
const CHANGED = "This was changed since you opened it. Reload to see the latest version and try again.";
const NOT_FOUND = "This item was not found. Reload the page and try again.";

const goal: Goal = {
  id: "goal-1",
  userId: ALICE,
  version: 0,
  title: "Land a summer internship",
  category: "Career",
  horizon: "long",
  status: "active",
};

const step = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: ALICE,
  version: 0,
  title: "Update my resume",
  category: "Career",
  goalId: "goal-1",
  priority: "medium",
  estimatedMinutes: 60,
  estimateSource: "assistant",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  ...extra,
});

// Friday 10:00 to 11:00 AM in Los Angeles.
const block: TimeBlock = {
  id: "step-accepted:block",
  userId: ALICE,
  version: 0,
  taskId: "step-accepted",
  start: "2026-12-04T18:00:00Z",
  end: "2026-12-04T19:00:00Z",
  status: "accepted",
};

const db = await createIntegrationDb();
const alice = db.as(ALICE);
const bob = db.as(BOB);

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

beforeEach(async () => {
  await db.reset();
  await alice.repos.goals.save(goal);
  await alice.repos.tasks.save(step("step-proposed", { acceptance: "proposed", title: "Write a cover letter" }));
  await alice.repos.tasks.save(step("step-accepted", { remindersEnabled: true }));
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

// A record saved once is at version 1, which is what the page shows.
const shown = (id: string, version = 1) => ({ id, version });
const report = (id: string, reportId: string, version = 1) => ({ id, version, reportId });
const savedTask = (id: string) => alice.repos.tasks.get(id);
const statusForm = (status: string) => {
  const form = new FormData();
  form.set("status", status);
  return form;
};

describe("accepting and rejecting suggested steps", () => {
  it("accepts a suggested step and refreshes the page", async () => {
    expect(await acceptStepAction(shown("step-proposed"))).toEqual({ status: "saved" });
    expect((await savedTask("step-proposed"))?.acceptance).toBe("accepted");
    expect(session.refreshes).toBe(1);
  });

  it("deletes a rejected suggestion", async () => {
    expect(await rejectStepAction(shown("step-proposed"))).toEqual({ status: "saved" });
    expect(await savedTask("step-proposed")).toBeUndefined();
  });

  it("refuses to reject a step the user already accepted", async () => {
    expect(await rejectStepAction(shown("step-accepted"))).toEqual({
      status: "error",
      error: "This step is already yours, so it cannot be rejected. Cancel it instead.",
    });
    expect(await savedTask("step-accepted")).toBeDefined();
  });

  it("refuses a change to a version the page no longer shows", async () => {
    await acceptStepAction(shown("step-proposed"));
    expect(await rejectStepAction(shown("step-proposed"))).toEqual({ status: "error", error: CHANGED });
    expect((await savedTask("step-proposed"))?.acceptance).toBe("accepted");
  });
});

describe("reporting progress and correcting a step", () => {
  it("saves a progress report and moves the step to in progress", async () => {
    expect(await reportStepAction(report("step-accepted", "report-1"), "partial")).toEqual({ status: "saved" });
    expect((await savedTask("step-accepted"))?.status).toBe("in-progress");
    expect(await alice.repos.progressReports.get("report-1")).toMatchObject({
      taskId: "step-accepted",
      kind: "partial",
      reportedAt: NOW,
    });
  });

  it("saves a retried report once", async () => {
    await reportStepAction(report("step-accepted", "report-1"), "partial");
    expect(await reportStepAction(report("step-accepted", "report-1"), "partial")).toEqual({ status: "saved" });
    expect(await alice.repos.progressReports.list()).toHaveLength(1);
  });

  it("completes a step and cancels its pending reminder, without completing the goal", async () => {
    await alice.repos.reminders.save({
      id: `${ALICE}:block:${block.id}:${block.start}`,
      userId: ALICE,
      version: 0,
      kind: "task",
      taskId: "step-accepted",
      timeBlockId: block.id,
      scheduledFor: block.start,
      status: "pending",
      deliveryKey: `block:${block.id}:${block.start}`,
    });

    await reportStepAction(report("step-accepted", "report-done"), "completed");

    expect((await savedTask("step-accepted"))?.status).toBe("completed");
    const reminder = (await alice.repos.reminders.list()).find((r) => r.taskId === "step-accepted");
    expect(reminder?.status).toBe("canceled");
    expect((await alice.repos.goals.get("goal-1"))?.status).toBe("active");
  });

  it("corrects a completed step back to in progress", async () => {
    await reportStepAction(report("step-accepted", "report-done"), "completed");
    expect(await correctStepAction(report("step-accepted", "report-fix", 2), null, statusForm("in-progress"))).toEqual({
      status: "saved",
    });
    expect((await savedTask("step-accepted"))?.status).toBe("in-progress");
  });

  it("rejects a report kind or status that the page never sends", async () => {
    expect(await reportStepAction(report("step-accepted", "report-1"), "finished")).toEqual({
      status: "error",
      error: INVALID,
    });
    expect(await correctStepAction(report("step-accepted", "report-2"), null, statusForm("done"))).toEqual({
      status: "error",
      error: INVALID,
    });
    expect((await savedTask("step-accepted"))?.status).toBe("not-started");
    expect(session.refreshes).toBe(0);
  });
});

describe("confirmGoalAction", () => {
  it("completes the goal only when the user confirms it", async () => {
    expect(await confirmGoalAction(shown("goal-1"))).toEqual({ status: "saved" });
    expect((await alice.repos.goals.get("goal-1"))?.status).toBe("completed");
  });
});

describe("goals actions: sign-in and ownership", () => {
  it("asks a signed-out visitor to sign in and changes nothing", async () => {
    session.current = undefined;
    expect(await acceptStepAction(shown("step-proposed"))).toEqual({
      status: "error",
      error: "Please sign in again.",
    });
    expect((await savedTask("step-proposed"))?.acceptance).toBe("proposed");
    expect(session.refreshes).toBe(0);
  });

  it("never reaches another user's goal or step, even with its id", async () => {
    await bob.repos.goals.save({ ...goal, id: "goal-bob", userId: BOB });
    await bob.repos.tasks.save({ ...step("step-bob", { acceptance: "proposed" }), userId: BOB, goalId: "goal-bob" });

    expect(await confirmGoalAction(shown("goal-bob"))).toEqual({ status: "error", error: NOT_FOUND });
    expect(await rejectStepAction(shown("step-bob"))).toEqual({ status: "error", error: NOT_FOUND });
    expect(await reportStepAction(report("step-bob", "report-bob"), "partial")).toEqual({
      status: "error",
      error: NOT_FOUND,
    });

    expect((await bob.repos.goals.get("goal-bob"))?.status).toBe("active");
    expect(await bob.repos.tasks.get("step-bob")).toMatchObject({ acceptance: "proposed", status: "not-started" });
    expect(await bob.repos.progressReports.list()).toEqual([]);
  });

  it("rejects a malformed record reference", async () => {
    expect(await acceptStepAction({ id: "step-proposed", version: -1 })).toEqual({ status: "error", error: INVALID });
    expect(await confirmGoalAction({ id: "", version: 1 })).toEqual({ status: "error", error: INVALID });
    expect(session.refreshes).toBe(0);
  });
});
