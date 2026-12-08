import { describe, expect, it } from "vitest";
import { checkProposedBlock, nextSchedulingSteps, type NextSchedulingStepsInput } from "@/domain/scheduling/next-steps";
import type { OpenQuestion, Task, TimeBlock, User } from "@/domain/records";

// Monday, November 30, 2026, 9:00 in Los Angeles (17:00 UTC).
const NOW = "2026-11-30T17:00:00Z";
const morning = [{ start: "09:00", end: "12:00" }];
const user = (
  availability: User["availability"] = { 1: morning, 2: morning, 3: morning, 4: morning, 5: morning },
): User => ({
  id: "alice",
  version: 1,
  timeZone: "America/Los_Angeles",
  availability,
  checkInTimes: [],
});

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  userId: "alice",
  version: 1,
  title: `Task ${id}`,
  category: "School",
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
  deadline: { at: "2026-12-05T07:59:00Z", source: "external" },
  estimatedMinutes: 60,
  estimateSource: "user",
  ...extra,
});

const proposed = (taskId: string, start: string, end: string, status: TimeBlock["status"] = "proposed"): TimeBlock => ({
  id: `${taskId}:block`,
  userId: "alice",
  version: 0,
  taskId,
  start,
  end,
  status,
});

const input = (extra: Partial<NextSchedulingStepsInput>): NextSchedulingStepsInput => ({
  tasks: [task("t1")],
  user: user(),
  blocks: [],
  commitments: [],
  questions: [],
  now: NOW,
  limit: 2,
  ...extra,
});

const openQuestion = (id: string, topic: OpenQuestion["topic"], taskId: string): OpenQuestion => ({
  id,
  userId: "alice",
  version: 1,
  taskId,
  topic,
  question: "?",
  status: "open",
});

describe("nextSchedulingSteps: what to ask or propose once a task has a deadline (T3 to T5)", () => {
  it("never schedules a task without a deadline, a finished task, or a task that already has a block", () => {
    const tasks = [
      task("no-deadline", { deadline: undefined }),
      task("done", { status: "completed" }),
      task("canceled", { status: "canceled" }),
      task("has-block"),
    ];
    const blocks = [proposed("has-block", "2026-12-01T17:00:00Z", "2026-12-01T18:00:00Z", "accepted")];
    expect(nextSchedulingSteps(input({ tasks, blocks }))).toEqual([]);
  });

  it("asks how long a task takes when it has no estimate, unless that question is already open", () => {
    const tasks = [
      task("t1", { estimatedMinutes: undefined, estimateSource: undefined }),
      task("t2", { estimatedMinutes: undefined }),
    ];
    const questions = [openQuestion("t2:effort", "effort", "t2")];
    expect(nextSchedulingSteps(input({ tasks, questions }))).toEqual([{ kind: "ask-effort", task: tasks[0] }]);
  });

  it("asks once when the user usually works if no availability is saved", () => {
    const tasks = [task("t1"), task("t2")];
    expect(nextSchedulingSteps(input({ tasks, user: user({}) }))).toEqual([
      { kind: "ask-availability", task: tasks[0] },
    ]);
    const asked = [openQuestion("t1:availability", "availability", "t1")];
    expect(nextSchedulingSteps(input({ tasks, user: user({}), questions: asked }))).toEqual([]);
  });

  it("proposes the earliest free block around fixed commitments and existing blocks", () => {
    const commitments = [
      { id: "c1", userId: "alice", version: 1, start: "2026-11-30T17:00:00Z", end: "2026-11-30T17:30:00Z" },
    ];
    const blocks = [proposed("other", "2026-11-30T17:30:00Z", "2026-11-30T18:00:00Z", "accepted")];
    expect(nextSchedulingSteps(input({ commitments, blocks }))).toEqual([
      { kind: "propose", task: task("t1"), block: proposed("t1", "2026-11-30T18:00:00Z", "2026-11-30T19:00:00Z") },
    ]);
  });

  it("does not double-book two tasks proposed in the same reply", () => {
    const steps = nextSchedulingSteps(input({ tasks: [task("t1"), task("t2")] }));
    expect(steps.map((step) => (step.kind === "propose" ? [step.block.start, step.block.end] : step.kind))).toEqual([
      ["2026-11-30T17:00:00Z", "2026-11-30T18:00:00Z"],
      ["2026-11-30T18:00:00Z", "2026-11-30T19:00:00Z"],
    ]);
  });

  it("proposes the next free slot after one the user turned down", () => {
    const steps = nextSchedulingSteps(
      input({ rejected: [{ start: "2026-11-30T17:00:00Z", end: "2026-11-30T18:00:00Z" }] }),
    );
    expect(steps).toEqual([
      { kind: "propose", task: task("t1"), block: proposed("t1", "2026-11-30T18:00:00Z", "2026-11-30T19:00:00Z") },
    ]);
  });

  describe("when the work does not fit before the deadline (#14)", () => {
    // Due Monday 10:30; 9:00 to 10:30 is free, but the task needs 2 hours.
    const tight = (id: string, extra: Partial<Task> = {}) =>
      task(id, { deadline: { at: "2026-11-30T18:30:00Z", source: "external" }, estimatedMinutes: 120, ...extra });

    it("proposes the longest free stretch as a shorter session, and says how long the task needs", () => {
      expect(nextSchedulingSteps(input({ tasks: [tight("t1")] }))).toEqual([
        {
          kind: "propose-shorter",
          task: tight("t1"),
          block: proposed("t1", "2026-11-30T17:00:00Z", "2026-11-30T18:30:00Z"),
          neededMinutes: 120,
        },
      ]);
    });

    it("proposes no session under 30 minutes, and says how long the task needs and how much is free", () => {
      const short = tight("t1", { deadline: { at: "2026-11-30T17:20:00Z", source: "external" }, estimatedMinutes: 60 });
      expect(nextSchedulingSteps(input({ tasks: [short] }))).toEqual([
        { kind: "no-fit", task: short, reason: "no-free-slot", neededMinutes: 60, longestFreeMinutes: 15 },
      ]);
    });

    it("says when the deadline has passed, and proposes nothing", () => {
      const late = task("t1", { deadline: { at: "2026-11-30T16:00:00Z", source: "external" } });
      expect(nextSchedulingSteps(input({ tasks: [late] }))).toEqual([
        { kind: "no-fit", task: late, reason: "deadline-passed" },
      ]);
    });

    it("proposes the next longest stretch after the user turns one down", () => {
      // Needs 4 hours by Tuesday noon: Monday 9 to 12 and Tuesday 9 to 12 are free.
      const big = task("t1", { deadline: { at: "2026-12-01T20:00:00Z", source: "external" }, estimatedMinutes: 240 });
      const steps = nextSchedulingSteps(
        input({ tasks: [big], rejected: [{ start: "2026-11-30T17:00:00Z", end: "2026-11-30T20:00:00Z" }] }),
      );
      expect(steps).toEqual([
        {
          kind: "propose-shorter",
          task: big,
          block: proposed("t1", "2026-12-01T17:00:00Z", "2026-12-01T20:00:00Z"),
          neededMinutes: 240,
        },
      ]);
    });

    it("counts a shorter session toward the limit and as busy for the next task", () => {
      expect(nextSchedulingSteps(input({ tasks: [tight("t1"), tight("t2")], limit: 1 })).map((s) => s.kind)).toEqual([
        "propose-shorter",
      ]);
      expect(nextSchedulingSteps(input({ tasks: [tight("t1"), tight("t2")] }))).toEqual([
        expect.objectContaining({ kind: "propose-shorter" }),
        { kind: "no-fit", task: tight("t2"), reason: "no-free-slot", neededMinutes: 120, longestFreeMinutes: 0 },
      ]);
    });
  });

  describe("a preferred time of day (#14; which preference applies to a task is chosen in #21)", () => {
    const evening = { start: "18:00", end: "21:00" };

    it("proposes a slot inside the preferred window when one fits, and flags nothing", () => {
      const steps = nextSchedulingSteps(input({ preferredWindows: { t1: { start: "10:00", end: "12:00" } } }));
      expect(steps).toEqual([
        { kind: "propose", task: task("t1"), block: proposed("t1", "2026-11-30T18:00:00Z", "2026-11-30T19:00:00Z") },
      ]);
    });

    it("says the preference could not be met when no slot inside it fits before the deadline", () => {
      expect(nextSchedulingSteps(input({ preferredWindows: { t1: evening } }))).toEqual([
        {
          kind: "propose",
          task: task("t1"),
          block: proposed("t1", "2026-11-30T17:00:00Z", "2026-11-30T18:00:00Z"),
          preferenceNotMet: evening,
        },
      ]);
    });

    it("says so on a shorter session too", () => {
      const tight = task("t1", { deadline: { at: "2026-11-30T18:30:00Z", source: "external" }, estimatedMinutes: 120 });
      expect(nextSchedulingSteps(input({ tasks: [tight], preferredWindows: { t1: evening } }))).toEqual([
        expect.objectContaining({ kind: "propose-shorter", preferenceNotMet: evening }),
      ]);
    });
  });

  it("adds at most the questions and proposals the reply still has room for", () => {
    const tasks = [task("t1"), task("t2"), task("t3")];
    expect(nextSchedulingSteps(input({ tasks, limit: 1 })).map((step) => step.task.id)).toEqual(["t1"]);
    expect(nextSchedulingSteps(input({ tasks, limit: 0 }))).toEqual([]);
  });
});

describe("checkProposedBlock: Accept books a proposal only if its time is still free", () => {
  // Tuesday, December 1, 9:00 to 10:00 in Los Angeles.
  const block = proposed("t1", "2026-12-01T17:00:00Z", "2026-12-01T18:00:00Z");
  const commitment = (start: string, end: string) => ({ id: "c1", userId: "alice", version: 0, start, end });
  const check = (extra: Partial<Parameters<typeof checkProposedBlock>[0]> = {}) =>
    checkProposedBlock({ block, blocks: [block], commitments: [], now: NOW, ...extra });

  it("is free when it has not started and nothing else takes its time, itself included", () => {
    expect(check()).toEqual({ kind: "free" });
  });

  it("is taken once its start has passed", () => {
    expect(check({ now: "2026-12-01T17:00:01Z" })).toEqual({ kind: "taken", reason: "started" });
  });

  it("is taken when a fixed commitment added since overlaps it", () => {
    const lecture = commitment("2026-12-01T17:30:00Z", "2026-12-01T19:00:00Z");
    expect(check({ commitments: [lecture] })).toEqual({ kind: "taken", reason: "overlaps" });
  });

  it("is taken when another block overlaps it", () => {
    const other = proposed("t2", "2026-12-01T16:30:00Z", "2026-12-01T17:30:00Z", "accepted");
    expect(check({ blocks: [block, other] })).toEqual({ kind: "taken", reason: "overlaps" });
  });

  it("is free when another commitment only touches its edges", () => {
    const before = commitment("2026-12-01T16:00:00Z", "2026-12-01T17:00:00Z");
    const after = { ...commitment("2026-12-01T18:00:00Z", "2026-12-01T19:00:00Z"), id: "c2" };
    expect(check({ commitments: [before, after] })).toEqual({ kind: "free" });
  });
});

describe("nextSchedulingSteps: steps the assistant proposed are not planned (#18)", () => {
  it("S3: skips a proposed step, even with a deadline and no estimate, and plans the accepted task", () => {
    const suggestion = task("t1", { acceptance: "proposed" });
    const unestimated = task("t3", { acceptance: "proposed", estimatedMinutes: undefined, estimateSource: undefined });
    const steps = nextSchedulingSteps(input({ tasks: [suggestion, unestimated, task("t2")] }));
    expect(steps.map((step) => [step.kind, step.task.id])).toEqual([["propose", "t2"]]);
  });
});
