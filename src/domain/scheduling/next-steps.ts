import { Temporal } from "temporal-polyfill";
import { recommendTimeBlock } from "@/domain/scheduling/recommend-time-block";
import type {
  FixedCommitment,
  Id,
  LocalWindow,
  OpenQuestion,
  Task,
  TimeBlock,
  TimeInterval,
  User,
} from "@/domain/records";

// What the assistant does next for a task that has a deadline: ask how long it takes, ask when the user
// usually works, propose a time block, or say that nothing fits before the deadline.
export type SchedulingStep =
  | { kind: "ask-effort"; task: Task }
  | { kind: "ask-availability"; task: Task }
  // preferenceNotMet is the task's preferred time of day when no slot inside it fits before the deadline.
  | { kind: "propose"; task: Task; block: TimeBlock; preferenceNotMet?: LocalWindow }
  // The whole estimate does not fit before the deadline, so the longest free stretch is offered as one session.
  | { kind: "propose-shorter"; task: Task; block: TimeBlock; neededMinutes: number; preferenceNotMet?: LocalWindow }
  | { kind: "no-fit"; task: Task; reason: "deadline-passed" }
  | { kind: "no-fit"; task: Task; reason: "no-free-slot"; neededMinutes: number; longestFreeMinutes: number };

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
  // The preferred time of day for a task, by task id; tried first, never over commitments or the deadline.
  preferredWindows?: Partial<Record<Id, LocalWindow>>;
}

export const blockId = (taskId: string): string => `${taskId}:block`;

// A shorter session is offered only when at least this much time is free before the deadline.
export const MIN_SESSION_MINUTES = 30;

export const intervalMinutes = ({ start, end }: TimeInterval): number =>
  Temporal.Instant.from(start).until(Temporal.Instant.from(end)).total({ unit: "minutes" });

export interface ProposedBlockCheckInput {
  block: TimeBlock;
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
}

export type ProposedBlockCheck = { kind: "free" } | { kind: "taken"; reason: "started" | "overlaps" };

const before = (a: string, b: string) => Temporal.Instant.compare(a, b) < 0;
// Touching edges are not overlaps, as in recommendTimeBlock.
export const overlaps = (a: TimeInterval, b: TimeInterval) => before(a.start, b.end) && before(b.start, a.end);

// A proposal waits for Accept while commitments and other blocks may be added, so Accept books it only if its
// time is still free and has not started (PRD Section 6: never double-booked, changes build on the latest state).
export function checkProposedBlock(input: ProposedBlockCheckInput): ProposedBlockCheck {
  const { block, now } = input;
  if (before(block.start, now)) return { kind: "taken", reason: "started" };
  const others = [...input.commitments, ...input.blocks.filter((other) => other.id !== block.id)];
  return others.some((other) => overlaps(other, block)) ? { kind: "taken", reason: "overlaps" } : { kind: "free" };
}

const isFinished = (task: Task) => task.status === "completed" || task.status === "canceled";
// A step the assistant proposed is not the user's plan until they accept it (PRD Section 6, "Plan changes").
const isSuggestion = (task: Task) => task.acceptance === "proposed";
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
    if (task.deadline === undefined || isFinished(task) || isSuggestion(task)) continue;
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
    const preferred = input.preferredWindows?.[task.id];
    // A preferred window is a wish: when nothing inside it fits before the deadline, the user is told (US-05).
    const notMet = preferred === undefined ? {} : { preferenceNotMet: preferred };
    const recommendation = recommendTimeBlock({
      now,
      timeZone: user.timeZone,
      task: { estimatedMinutes: task.estimatedMinutes, deadline: task.deadline.at },
      availability: user.availability,
      fixedCommitments: busy,
      existingBlocks: [],
      ...(preferred === undefined ? {} : { preferredWindow: preferred }),
    });
    const proposal = (interval: TimeInterval): TimeBlock => ({
      id: blockId(task.id),
      userId: user.id,
      version: 0,
      taskId: task.id,
      ...interval,
      status: "proposed",
    });
    if (recommendation.kind === "scheduled") {
      const flag = recommendation.preference === "unavailable" ? notMet : {};
      steps.push({ kind: "propose", task, block: proposal(recommendation.block), ...flag });
      busy.push(recommendation.block);
    } else if (recommendation.kind === "infeasible" && recommendation.reason === "deadline-passed") {
      steps.push({ kind: "no-fit", task, reason: "deadline-passed" });
    } else if (recommendation.kind === "infeasible") {
      // The deadline stays as it is (PRD US-02); the longest free stretch is offered as a shorter session.
      const free = recommendation.longestFree;
      const freeMinutes = free === undefined ? 0 : intervalMinutes(free);
      if (free !== undefined && freeMinutes >= MIN_SESSION_MINUTES) {
        steps.push({
          kind: "propose-shorter",
          task,
          block: proposal(free),
          neededMinutes: task.estimatedMinutes,
          ...notMet,
        });
        busy.push(free);
      } else {
        steps.push({
          kind: "no-fit",
          task,
          reason: "no-free-slot",
          neededMinutes: task.estimatedMinutes,
          longestFreeMinutes: freeMinutes,
        });
      }
    }
  }
  return steps;
}
