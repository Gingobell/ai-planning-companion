import type { FixedCommitment, OpenQuestion, Task, TimeBlock, TimeInterval, User } from "@/domain/records";

// What the assistant does next for a task that has a deadline: ask how long it takes, ask when the user
// usually works, propose a time block, or say that nothing fits before the deadline.
export type SchedulingStep =
  | { kind: "ask-effort"; task: Task }
  | { kind: "ask-availability"; task: Task }
  | { kind: "propose"; task: Task; block: TimeBlock }
  | { kind: "no-fit"; task: Task; reason: "deadline-passed" | "no-free-slot" };

export interface NextSchedulingStepsInput {
  // The tasks to consider, in the order they should be handled.
  tasks: Task[];
  user: User;
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  questions: OpenQuestion[];
  now: string;
  // Questions and proposals this reply may still add.
  limit: number;
  // Slots the user turned down ("Another time"), kept free for this proposal.
  rejected?: TimeInterval[];
}

export const blockId = (taskId: string): string => `${taskId}:block`;

export function nextSchedulingSteps(input: NextSchedulingStepsInput): SchedulingStep[] {
  void input;
  throw new Error("not implemented");
}
