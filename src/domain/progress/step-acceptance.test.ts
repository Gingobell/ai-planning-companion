import { describe, expect, it } from "vitest";
import type { Task } from "@/domain/records";
import { acceptStep } from "@/domain/progress/step-acceptance";

function step(acceptance: Task["acceptance"]): Task {
  return {
    id: "task-1",
    userId: "user-1",
    version: 2,
    goalId: "goal-1",
    title: "Draft the outline",
    category: "Coursework",
    priority: "medium",
    status: "not-started",
    remindersEnabled: false,
    acceptance,
  };
}

describe("acceptStep", () => {
  describe("G2: the user accepts a proposed step", () => {
    it("marks a proposed step as accepted", () => {
      expect(acceptStep(step("proposed"))).toEqual({ kind: "accepted", task: step("accepted") });
    });

    it("leaves an accepted step unchanged", () => {
      expect(acceptStep(step("accepted"))).toEqual({ kind: "unchanged", task: step("accepted") });
    });
  });
});
