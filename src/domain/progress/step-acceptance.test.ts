import { describe, expect, it } from "vitest";
import type { Task } from "@/domain/records";
import { acceptStep, rejectStep } from "@/domain/progress/step-acceptance";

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

describe("rejectStep", () => {
  describe("G2: the user rejects a proposed step", () => {
    it("tells the caller to delete a proposed step, since it was never the user's own record", () => {
      expect(rejectStep(step("proposed"))).toEqual({ kind: "delete", taskId: "task-1" });
    });

    it("refuses to reject a step the user already accepted", () => {
      expect(rejectStep(step("accepted"))).toEqual({ kind: "refused", reason: "already-accepted" });
    });
  });
});
