import { recommendTimeBlock } from "@/domain/scheduling/recommend-time-block";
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

export interface ProposedBlockCheckInput {
  block: TimeBlock;
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
}

export type ProposedBlockCheck = { kind: "free" } | { kind: "taken"; reason: "started" | "overlaps" };

export function checkProposedBlock(input: ProposedBlockCheckInput): ProposedBlockCheck {
  void input;
  return { kind: "free" };
}

const isFinished = (task: Task) => task.status === "completed" || task.status === "canceled";
const hasOpen = (questions: OpenQuestion[], topic: OpenQuestion["topic"], taskId?: string) =>
  questions.some((q) => q.status === "open" && q.topic === topic && (taskId === undefined || q.taskId === taskId));

// Chooses, per task, the one next step towards a time block (PRD US-02, US-06). A task without a deadline is
// never scheduled; duration and working hours are asked, never invented; a proposal is "proposed" until the user
// accepts it. Proposals made here count as busy for the next task, so one reply never double-books.
export function nextSchedulingSteps(input: NextSchedulingStepsInput): SchedulingStep[] {
  const { user, now, limit } = input;
  const steps: SchedulingStep[] = [];
  const busy = [...input.commitments, ...input.blocks, ...(input.rejected ?? [])].map(({ start, end }) => ({
    start,
    end,
  }));
  const hasAvailability = Object.values(user.availability).some((windows) => windows.length > 0);
  let askedAvailability = hasOpen(input.questions, "availability");
  const counted = () => steps.filter((step) => step.kind !== "no-fit").length;

  for (const task of input.tasks) {
    if (counted() >= limit) break;
    if (task.deadline === undefined || isFinished(task)) continue;
    if (input.blocks.some((block) => block.taskId === task.id)) continue;
    if (task.estimatedMinutes === undefined) {
      if (!hasOpen(input.questions, "effort", task.id)) steps.push({ kind: "ask-effort", task });
      continue;
    }
    if (!hasAvailability) {
      if (!askedAvailability) steps.push({ kind: "ask-availability", task });
      askedAvailability = true;
      continue;
    }
    const recommendation = recommendTimeBlock({
      now,
      timeZone: user.timeZone,
      task: { estimatedMinutes: task.estimatedMinutes, deadline: task.deadline.at },
      availability: user.availability,
      fixedCommitments: busy,
      existingBlocks: [],
    });
    if (recommendation.kind === "scheduled") {
      const block: TimeBlock = {
        id: blockId(task.id),
        userId: user.id,
        version: 0,
        taskId: task.id,
        ...recommendation.block,
        status: "proposed",
      };
      steps.push({ kind: "propose", task, block });
      busy.push(recommendation.block);
    } else if (recommendation.kind === "infeasible") {
      steps.push({ kind: "no-fit", task, reason: recommendation.reason });
    }
  }
  return steps;
}
