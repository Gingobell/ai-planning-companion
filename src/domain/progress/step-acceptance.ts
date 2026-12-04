import type { Task } from "@/domain/records";

export type AcceptStepResult = { kind: "accepted"; task: Task } | { kind: "unchanged"; task: Task };

export function acceptStep(task: Task): AcceptStepResult {
  void task;
  throw new Error("not implemented");
}
