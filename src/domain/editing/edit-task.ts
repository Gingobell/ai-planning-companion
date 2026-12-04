import type { Goal, Id, Task, TimeBlock } from "@/domain/records";

// Fields a direct edit may change; null clears an optional field. Status goes through the progress rules (#30).
export interface TaskChange {
  title?: string;
  category?: string;
  deadline?: string | null;
  priority?: Task["priority"];
  estimatedMinutes?: number | null;
  goalId?: Id | null;
}

export interface EditTaskInput {
  task: Task;
  change: TaskChange;
  // All of the user's blocks and goals.
  blocks: TimeBlock[];
  goals: Goal[];
  now: string;
}

export type TaskConflict =
  | { reason: "empty-title" }
  | { reason: "empty-category" }
  | { reason: "bad-estimate" }
  | { reason: "deadline-in-past" }
  | { reason: "blocks-after-deadline"; block: TimeBlock }
  | { reason: "blocks-need-deadline" }
  | { reason: "unknown-goal" };

export type EditTaskResult =
  { kind: "edited"; task: Task } | { kind: "unchanged" } | { kind: "conflict"; conflict: TaskConflict };

export function editTask(input: EditTaskInput): EditTaskResult {
  void input;
  return { kind: "unchanged" };
}
