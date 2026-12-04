import { beforeEach, describe, expect, it } from "vitest";
import type { Goal, Task, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import type { ApplyContext } from "@/server/preferences/apply";
import {
  acceptProposedStep,
  confirmGoal,
  correctStep,
  goalsView,
  rejectProposedStep,
  renameStep,
  reportStepProgress,
} from "@/server/goals/apply";

const USER = "user-1";
const OTHER = "user-2";
// 08:00 on Tuesday, December 1, 2026 in Los Angeles.
const NOW = "2026-12-01T16:00:00Z";

const settings: User = {
  id: USER,
  version: 0,
  timeZone: "America/Los_Angeles",
  availability: {},
  checkInTimes: [],
};

function goal(id: string, status: Goal["status"] = "active"): Goal {
  return {
    id,
    userId: USER,
    version: 0,
    title: "Finish the course project",
    category: "Coursework",
    horizon: "short",
    status,
  };
}

function step(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    userId: USER,
    version: 0,
    goalId: "g1",
    title: "Draft the outline",
    category: "Coursework",
    priority: "medium",
    status: "not-started",
    remindersEnabled: false,
    acceptance: "accepted",
    ...overrides,
  };
}

let repos: ScopedRepositories;
let otherRepos: ScopedRepositories;
let context: ApplyContext;

beforeEach(async () => {
  const store = createMemoryStore();
  repos = scopeToUser(store.repos, USER);
  otherRepos = scopeToUser(store.repos, OTHER);
  context = { repos, userId: USER, now: NOW };
  await repos.user.save(settings);
  await repos.goals.save(goal("g1"));
});

describe("proposed steps (G2)", () => {
  it("accepts a proposed step", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    expect(await acceptProposedStep(context, "s1")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("accepted");
  });

  it("deletes a rejected proposed step", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    expect(await rejectProposedStep(context, "s1")).toEqual({ status: "saved" });
    expect(await repos.tasks.get("s1")).toBeUndefined();
  });

  it("refuses to reject an accepted step and keeps it", async () => {
    await repos.tasks.save(step("s1"));
    expect(await rejectProposedStep(context, "s1")).toMatchObject({ status: "error" });
    expect(await repos.tasks.get("s1")).toBeDefined();
  });

  it("renames a step, before or after it is accepted", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    expect(await renameStep(context, "s1", "Outline the report")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.title).toBe("Outline the report");
  });
});

describe("progress reports (G3)", () => {
  it("saves partial progress with a progress report", async () => {
    await repos.tasks.save(step("s1"));
    expect(await reportStepProgress(context, "s1", "partial")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.status).toBe("in-progress");
    const reports = await repos.progressReports.list();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ taskId: "s1", kind: "partial", reportedAt: NOW });
  });

  it("refuses a report on a completed step and saves no report", async () => {
    await repos.tasks.save(step("s1", { status: "completed" }));
    expect(await reportStepProgress(context, "s1", "partial")).toMatchObject({ status: "error" });
    expect(await repos.progressReports.list()).toEqual([]);
  });

  it("saves one report when two reports are sent at once from one page", async () => {
    await repos.tasks.save(step("s1"));
    // Both read version 0, so the second finds the report id taken and stops.
    const results = await Promise.all([
      reportStepProgress(context, "s1", "partial"),
      reportStepProgress(context, "s1", "completed"),
    ]);
    expect(results.filter((result) => result.status === "saved")).toHaveLength(1);
    expect(await repos.progressReports.list()).toHaveLength(1);
    const reportKind = (await repos.progressReports.list())[0]?.kind;
    const expectedStatus = reportKind === "partial" ? "in-progress" : "completed";
    expect((await repos.tasks.get("s1"))?.status).toBe(expectedStatus);
  });

  it("removes pending reminders when a step is completed", async () => {
    await repos.tasks.save(step("s1", { remindersEnabled: true }));
    await repos.reminders.save({
      id: `${USER}:block:b1`,
      version: 0,
      kind: "task",
      taskId: "s1",
      timeBlockId: "b1",
      scheduledFor: "2026-12-02T17:00:00Z",
      deliveryKey: "block:b1:2026-12-02T17:00:00Z",
      status: "pending",
    });
    expect(await reportStepProgress(context, "s1", "completed")).toEqual({ status: "saved" });
    expect((await repos.reminders.list())[0]?.status).toBe("canceled");
  });
});

describe("corrections (G4)", () => {
  it("reopens a step marked done by mistake and records the correction", async () => {
    await repos.tasks.save(step("s1", { status: "completed" }));
    expect(await correctStep(context, "s1", "in-progress")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.status).toBe("in-progress");
    expect((await repos.progressReports.list())[0]).toMatchObject({ taskId: "s1", kind: "correction" });
  });
});

describe("goal completion (G5)", () => {
  it("completes a goal only through its own action", async () => {
    await repos.tasks.save(step("s1"));
    await reportStepProgress(context, "s1", "completed");
    expect((await repos.goals.get("g1"))?.status).toBe("active");
    expect(await confirmGoal(context, "g1")).toEqual({ status: "saved" });
    expect((await repos.goals.get("g1"))?.status).toBe("completed");
  });
});

describe("account isolation (G6)", () => {
  it("finds nothing when another account uses this account's ids", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    const other: ApplyContext = { repos: otherRepos, userId: OTHER, now: NOW };
    expect(await acceptProposedStep(other, "s1")).toMatchObject({ status: "error" });
    expect(await rejectProposedStep(other, "s1")).toMatchObject({ status: "error" });
    expect(await reportStepProgress(other, "s1", "partial")).toMatchObject({ status: "error" });
    expect(await confirmGoal(other, "g1")).toMatchObject({ status: "error" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("proposed");
    expect((await repos.goals.get("g1"))?.status).toBe("active");
  });
});

describe("goalsView (G1)", () => {
  it("lists active goals with their steps, other tasks, then completed goals", () => {
    const goals = [goal("g2", "completed"), goal("g1")];
    const tasks = [
      step("s1", { status: "completed" }),
      step("s2"),
      step("s3", { goalId: "g2", status: "completed" }),
      step("t1", { goalId: undefined }),
    ];
    const view = goalsView(goals, tasks);
    expect(view.active.map((entry) => entry.goal.id)).toEqual(["g1"]);
    expect(view.active[0]?.steps.map((task) => task.id)).toEqual(["s1", "s2"]);
    expect(view.active[0]?.progress).toMatchObject({ completed: 1, total: 2, allStepsDone: false });
    expect(view.otherTasks.map((task) => task.id)).toEqual(["t1"]);
    expect(view.completed.map((entry) => entry.goal.id)).toEqual(["g2"]);
  });
});
