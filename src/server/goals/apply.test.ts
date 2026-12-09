import { beforeEach, describe, expect, it } from "vitest";
import type { Goal, Task, User } from "@/domain/records";
import { createMemoryStore } from "@/data/memory/repositories";
import { scopeToUser, type ScopedRepositories } from "@/data/scoped-repositories";
import type { ApplyContext } from "@/server/preferences/apply";
import {
  acceptProposedStep,
  changeGoalCategory,
  confirmGoal,
  deadlineText,
  correctStep,
  goalsView,
  rejectProposedStep,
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

// The version each page showed: a record saved once is at version 1.
const at = (id: string, version = 1) => ({ id, version });

describe("proposed steps (G2)", () => {
  it("accepts a proposed step", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    expect(await acceptProposedStep(context, at("s1"))).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("accepted");
  });

  it("deletes a rejected proposed step", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    expect(await rejectProposedStep(context, at("s1"))).toEqual({ status: "saved" });
    expect(await repos.tasks.get("s1")).toBeUndefined();
  });

  it("refuses to reject an accepted step and keeps it", async () => {
    await repos.tasks.save(step("s1"));
    expect(await rejectProposedStep(context, at("s1"))).toMatchObject({ status: "error" });
    expect(await repos.tasks.get("s1")).toBeDefined();
  });

  it("keeps a step that another tab accepted while this one rejected it", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    // The other tab accepts the step right after this action reads it.
    const racing: ApplyContext = {
      ...context,
      repos: {
        ...repos,
        tasks: {
          ...repos.tasks,
          get: async (id) => {
            const task = await repos.tasks.get(id);
            if (task !== undefined) await repos.tasks.save({ ...task, acceptance: "accepted" });
            return task;
          },
        },
      },
    };
    expect(await rejectProposedStep(racing, at("s1"))).toMatchObject({ status: "error" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("accepted");
  });

  it("refuses to accept a step the page showed at an older version", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    await repos.tasks.save(step("s1", { acceptance: "proposed", title: "Renamed elsewhere", version: 1 }));
    expect(await acceptProposedStep(context, at("s1"))).toMatchObject({ status: "error" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("proposed");
  });
});

describe("progress reports (G3)", () => {
  const report = (id: string, reportId: string, version = 1) => ({ id, version, reportId });

  it("saves partial progress with a progress report", async () => {
    await repos.tasks.save(step("s1"));
    expect(await reportStepProgress(context, report("s1", "r1"), "partial")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.status).toBe("in-progress");
    const reports = await repos.progressReports.list();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ id: "r1", taskId: "s1", kind: "partial", reportedAt: NOW });
  });

  it("records a second work session on a step already in progress", async () => {
    await repos.tasks.save(step("s1", { status: "in-progress" }));
    expect(await reportStepProgress(context, report("s1", "r1"), "partial")).toEqual({ status: "saved" });
    expect(await reportStepProgress(context, report("s1", "r2"), "partial")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.status).toBe("in-progress");
    expect((await repos.progressReports.list()).map((saved) => saved.id).sort()).toEqual(["r1", "r2"]);
  });

  it("saves a retried report once", async () => {
    await repos.tasks.save(step("s1"));
    expect(await reportStepProgress(context, report("s1", "r1"), "partial")).toEqual({ status: "saved" });
    expect(await reportStepProgress(context, report("s1", "r1"), "partial")).toEqual({ status: "saved" });
    expect(await repos.progressReports.list()).toHaveLength(1);
  });

  it("refuses a report from a page that showed an older version", async () => {
    await repos.tasks.save(step("s1"));
    await repos.tasks.save(step("s1", { title: "Renamed elsewhere", version: 1 }));
    expect(await reportStepProgress(context, report("s1", "r1"), "completed")).toMatchObject({ status: "error" });
    expect((await repos.tasks.get("s1"))?.status).toBe("not-started");
    expect(await repos.progressReports.list()).toEqual([]);
  });

  it("refuses a report on a completed step and saves no report", async () => {
    await repos.tasks.save(step("s1", { status: "completed" }));
    expect(await reportStepProgress(context, report("s1", "r1"), "partial")).toMatchObject({ status: "error" });
    expect(await repos.progressReports.list()).toEqual([]);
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
    expect(await reportStepProgress(context, report("s1", "r1"), "completed")).toEqual({ status: "saved" });
    expect((await repos.reminders.list())[0]?.status).toBe("canceled");
  });
});

describe("corrections (G4)", () => {
  it("reopens a step marked done by mistake and records the correction", async () => {
    await repos.tasks.save(step("s1", { status: "completed" }));
    expect(await correctStep(context, { ...at("s1"), reportId: "r1" }, "in-progress")).toEqual({ status: "saved" });
    expect((await repos.tasks.get("s1"))?.status).toBe("in-progress");
    expect((await repos.progressReports.list())[0]).toMatchObject({ taskId: "s1", kind: "correction" });
  });
});

describe("goal completion (G5)", () => {
  it("completes a goal only through its own action", async () => {
    await repos.tasks.save(step("s1"));
    await reportStepProgress(context, { ...at("s1"), reportId: "r1" }, "completed");
    expect((await repos.goals.get("g1"))?.status).toBe("active");
    expect(await confirmGoal(context, at("g1"))).toEqual({ status: "saved" });
    expect((await repos.goals.get("g1"))?.status).toBe("completed");
  });

  it("completes a goal that has no steps", async () => {
    expect(await confirmGoal(context, at("g1"))).toEqual({ status: "saved" });
    expect((await repos.goals.get("g1"))?.status).toBe("completed");
  });

  it("refuses to complete a goal the page showed at an older version", async () => {
    await repos.goals.save({ ...goal("g1"), title: "Renamed elsewhere", version: 1 });
    expect(await confirmGoal(context, at("g1"))).toMatchObject({ status: "error" });
    expect((await repos.goals.get("g1"))?.status).toBe("active");
  });
});

describe("account isolation (G6)", () => {
  it("finds nothing when another account uses this account's ids", async () => {
    await repos.tasks.save(step("s1", { acceptance: "proposed" }));
    const other: ApplyContext = { repos: otherRepos, userId: OTHER, now: NOW };
    expect(await acceptProposedStep(other, at("s1"))).toMatchObject({ status: "error" });
    expect(await rejectProposedStep(other, at("s1"))).toMatchObject({ status: "error" });
    expect(await reportStepProgress(other, { ...at("s1"), reportId: "r1" }, "partial")).toMatchObject({
      status: "error",
    });
    expect(await confirmGoal(other, at("g1"))).toMatchObject({ status: "error" });
    expect((await repos.tasks.get("s1"))?.acceptance).toBe("proposed");
    expect((await repos.goals.get("g1"))?.status).toBe("active");
  });
});

describe("goalsView (G1)", () => {
  it("lists active goals with their steps, other tasks, completed goals, then canceled goals", () => {
    const goals = [goal("g2", "completed"), goal("g1"), goal("g3", "canceled")];
    const tasks = [
      step("s1", { status: "completed" }),
      step("s2"),
      step("s3", { goalId: "g2", status: "completed" }),
      step("s4", { goalId: "g3" }),
      step("t1", { goalId: undefined }),
    ];
    const view = goalsView(goals, tasks);
    expect(view.active.map((entry) => entry.goal.id)).toEqual(["g1"]);
    expect(view.active[0]?.steps.map((task) => task.id)).toEqual(["s1", "s2"]);
    expect(view.active[0]?.progress).toMatchObject({ completed: 1, total: 2, allStepsDone: false });
    expect(view.otherTasks.map((task) => task.id)).toEqual(["t1"]);
    expect(view.completed.map((entry) => entry.goal.id)).toEqual(["g2"]);
    expect(view.canceled.map((entry) => entry.goal.id)).toEqual(["g3"]);
    expect(view.canceled[0]?.steps.map((task) => task.id)).toEqual(["s4"]);
  });
});

describe("goal category (acceptance A2)", () => {
  it("changes a goal's category, trimmed", async () => {
    expect(await changeGoalCategory(context, at("g1"), "  School ")).toEqual({ status: "saved" });
    expect((await repos.goals.get("g1"))?.category).toBe("School");
  });

  it("refuses an empty category and keeps the old one", async () => {
    expect(await changeGoalCategory(context, at("g1"), "   ")).toMatchObject({ status: "error" });
    expect((await repos.goals.get("g1"))?.category).toBe("Coursework");
  });

  it("refuses a change from a page that showed an older version", async () => {
    await repos.goals.save({ ...goal("g1"), title: "Renamed elsewhere", version: 1 });
    expect(await changeGoalCategory(context, at("g1"), "School")).toMatchObject({ status: "error" });
    expect((await repos.goals.get("g1"))?.category).toBe("Coursework");
  });

  it("cannot change another user's goal", async () => {
    await otherRepos.goals.save({ ...goal("g2"), userId: OTHER });
    expect(await changeGoalCategory(context, at("g2"), "School")).toMatchObject({ status: "error" });
    expect((await otherRepos.goals.get("g2"))?.category).toBe("Coursework");
  });
});

describe("deadline text (acceptance A1)", () => {
  const zone = "America/Los_Angeles";

  it("shows an external deadline as due, in the user's time zone", () => {
    expect(deadlineText({ at: "2026-12-11T07:59:00Z", source: "external" }, zone)).toBe("Due Thu, Dec 10, 11:59 PM");
  });

  it("shows an agreed deadline as a target date", () => {
    expect(deadlineText({ at: "2026-12-12T07:59:00Z", source: "agreed" }, zone)).toBe(
      "Target date Fri, Dec 11, 11:59 PM",
    );
  });

  it("says when there is no deadline", () => {
    expect(deadlineText(undefined, zone)).toBe("No deadline");
  });
});
