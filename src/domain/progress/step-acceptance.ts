import type { Task } from "@/domain/records";

export type AcceptStepResult = { kind: "accepted"; task: Task } | { kind: "unchanged"; task: Task };

export function acceptStep(task: Task): AcceptStepResult {
  if (task.acceptance === "accepted") return { kind: "unchanged", task };
  return { kind: "accepted", task: { ...task, acceptance: "accepted" } };
}

export type RejectStepResult = { kind: "delete"; taskId: Task["id"] } | { kind: "refused"; reason: "already-accepted" };

export function rejectStep(task: Task): RejectStepResult {
  if (task.acceptance === "accepted") return { kind: "refused", reason: "already-accepted" };
  return { kind: "delete", taskId: task.id };
}
