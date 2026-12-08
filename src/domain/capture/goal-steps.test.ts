import { describe, expect, it } from "vitest";
import { planGoalSteps, type GoalStepsContext, type ProposedStep } from "@/domain/capture/goal-steps";
import type { Goal, Task } from "@/domain/records";

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({
  id,
  userId: "alice",
  version: 1,
  title: "Land a summer internship",
  category: "Career",
  horizon: "long",
  status: "active",
  ...extra,
});

const NEW_GOAL = goal("msg-1:goal:0");
const LISTED_GOAL = goal("goal-old", { title: "Run a half marathon", category: "Health" });

const context = (extra: Partial<GoalStepsContext> = {}): GoalStepsContext => ({
  userId: "alice",
  messageId: "msg-1",
  newGoals: [NEW_GOAL],
  listedGoals: [LISTED_GOAL],
  tasks: [],
  maxTitleLength: 200,
  ...extra,
});

const step = (title: string, extra: Partial<ProposedStep> = {}): ProposedStep => ({ goalIndex: 0, title, ...extra });

const existingStep = (title: string, goalId: string): Task => ({
  id: `task-${title}`,
  userId: "alice",
  version: 1,
  title,
  category: "Career",
  goalId,
  priority: "medium",
  status: "not-started",
  remindersEnabled: false,
  acceptance: "accepted",
});

const titles = (tasks: Task[]) => tasks.map((task) => task.title);

describe("planGoalSteps (#18)", () => {
  it("S1, S4: a step for a goal from this message is a proposed task with the assistant's estimate and no deadline", () => {
    expect(planGoalSteps([step("Update the resume", { minutes: 60 })], context())).toEqual([
      {
        id: "msg-1:step:0",
        userId: "alice",
        version: 0,
        title: "Update the resume",
        category: "Career",
        goalId: "msg-1:goal:0",
        priority: "medium",
        status: "not-started",
        remindersEnabled: false,
        acceptance: "proposed",
        estimatedMinutes: 60,
        estimateSource: "assistant",
      },
    ]);
  });

  it("S2: a step for a listed goal is linked to that goal and takes its category", () => {
    const [planned] = planGoalSteps([{ existingGoalIndex: 0, title: "Run 5 km twice a week" }], context());
    expect(planned).toMatchObject({ goalId: "goal-old", category: "Health", acceptance: "proposed" });
  });

  it("S2: a step that points at no goal, an unknown goal or a goal that is not active is dropped", () => {
    const done = goal("goal-done", { status: "completed" });
    const planned = planGoalSteps(
      [
        { title: "No goal" },
        step("Unknown new goal", { goalIndex: 3 }),
        { existingGoalIndex: 5, title: "Unknown listed goal" },
        { existingGoalIndex: 1, title: "Completed goal" },
      ],
      context({ listedGoals: [LISTED_GOAL, done] }),
    );
    expect(planned).toEqual([]);
  });

  it("S4: an estimate that is not a valid duration is dropped, and the step is kept without one", () => {
    const planned = planGoalSteps(
      [step("Zero", { minutes: 0 }), step("Fraction", { minutes: 1.5 }), step("Over a day", { minutes: 24 * 60 + 1 })],
      context(),
    );
    expect(titles(planned)).toEqual(["Zero", "Fraction", "Over a day"]);
    for (const task of planned) {
      expect(task).not.toHaveProperty("estimatedMinutes");
      expect(task).not.toHaveProperty("estimateSource");
    }
  });

  it("S6: keeps at most five steps per goal, counted separately for each goal", () => {
    const many = ["A", "B", "C", "D", "E", "F"].map((title) => step(title));
    const listed = { existingGoalIndex: 0, title: "G" };
    expect(titles(planGoalSteps([...many, listed], context()))).toEqual(["A", "B", "C", "D", "E", "G"]);
  });

  it("S6: trims titles and drops empty ones and ones over the length limit", () => {
    const planned = planGoalSteps([step("  Update the resume  "), step("   "), step("x".repeat(201))], context());
    expect(titles(planned)).toEqual(["Update the resume"]);
  });

  it("S6: drops a step that repeats an existing or earlier step of the same goal, ignoring case", () => {
    const planned = planGoalSteps(
      [
        step("update the RESUME"),
        step("Practice interviews"),
        step("practice interviews"),
        { existingGoalIndex: 0, title: "Practice interviews" },
      ],
      context({ tasks: [existingStep("Update the resume", "msg-1:goal:0")] }),
    );
    expect(planned.map(({ title, goalId }) => [title, goalId])).toEqual([
      ["Practice interviews", "msg-1:goal:0"],
      ["Practice interviews", "goal-old"],
    ]);
  });

  it("S1: ids follow the position in the model's list, so a retry of the same message finds the same steps", () => {
    const planned = planGoalSteps([step("A"), { title: "No goal" }, step("C")], context());
    expect(planned.map((task) => task.id)).toEqual(["msg-1:step:0", "msg-1:step:2"]);
  });
});
