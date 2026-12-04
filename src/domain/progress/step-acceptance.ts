import type { Task } from "@/domain/records";

export type AcceptStepResult = { kind: "accepted"; task: Task } | { kind: "unchanged"; task: Task };

export function acceptStep(task: Task): AcceptStepResult {
  if (task.acceptance === "accepted") return { kind: "unchanged", task };
  return { kind: "accepted", task: { ...task, acceptance: "accepted" } };
}
