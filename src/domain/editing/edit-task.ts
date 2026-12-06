import { Temporal } from "temporal-polyfill";
import { isValidMinutes } from "@/domain/clarification/effort-questions";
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

const before = (a: string, b: string) => Temporal.Instant.compare(a, b) < 0;

type Applied = { kind: "ok"; task: Task } | { kind: "conflict"; conflict: TaskConflict };
const ok = (task: Task): Applied => ({ kind: "ok", task });
const refuse = (conflict: TaskConflict): Applied => ({ kind: "conflict", conflict });

type OptionalField = "deadline" | "estimatedMinutes" | "estimateSource" | "goalId";

// A copy without the cleared fields, so a cleared field is missing rather than undefined, as saved records are.
function without(task: Task, ...fields: OptionalField[]): Task {
  const copy = { ...task };
  for (const field of fields) delete copy[field];
  return copy;
}

function applyText(task: Task, field: "title" | "category", value: string | undefined): Applied {
  if (value === undefined) return ok(task);
  const text = value.trim();
  if (text !== "") return ok({ ...task, [field]: text });
  return refuse({ reason: field === "title" ? "empty-title" : "empty-category" });
}

function applyEstimate(task: Task, minutes: number | null | undefined): Applied {
  if (minutes === undefined) return ok(task);
  const rest = without(task, "estimatedMinutes", "estimateSource");
  if (minutes === null) return ok(rest);
  return isValidMinutes(minutes)
    ? ok({ ...rest, estimatedMinutes: minutes, estimateSource: "user" })
    : refuse({ reason: "bad-estimate" });
}

export type DeadlineConflict = Extract<TaskConflict, { reason: "blocks-after-deadline" | "blocks-need-deadline" }>;

// A block must end by its task's deadline, and a task without a deadline has no blocks (PRD Section 6). Undo
// runs the same check before it restores a task.
export function deadlineConflict(task: Task, blocks: TimeBlock[]): DeadlineConflict | undefined {
  const own = blocks.filter((block) => block.taskId === task.id);
  if (task.deadline === undefined) return own.length === 0 ? undefined : { reason: "blocks-need-deadline" };
  const at = task.deadline.at;
  const late = own.find((block) => before(at, block.end));
  return late === undefined ? undefined : { reason: "blocks-after-deadline", block: late };
}

function applyDeadline(task: Task, at: string | null | undefined, input: EditTaskInput): Applied {
  if (at === undefined) return ok(task);
  const { deadline } = task;
  if (deadline !== undefined && at !== null && Temporal.Instant.compare(deadline.at, at) === 0) return ok(task);
  if (at !== null && before(at, input.now)) return refuse({ reason: "deadline-in-past" });
  // A date the user types is their own fact; a changed agreed target stays agreed.
  const edited =
    at === null ? without(task, "deadline") : { ...task, deadline: { at, source: deadline?.source ?? "external" } };
  const conflict = deadlineConflict(edited, input.blocks);
  return conflict === undefined ? ok(edited) : refuse(conflict);
}

function applyGoal(task: Task, goalId: Id | null | undefined, goals: Goal[]): Applied {
  if (goalId === undefined) return ok(task);
  const rest = without(task, "goalId");
  if (goalId === null) return ok(rest);
  return goals.some((goal) => goal.id === goalId) ? ok({ ...rest, goalId }) : refuse({ reason: "unknown-goal" });
}

const editable = (task: Task) =>
  JSON.stringify([
    task.title,
    task.category,
    task.priority,
    task.estimatedMinutes,
    task.estimateSource,
    task.goalId,
    task.deadline?.at,
    task.deadline?.source,
  ]);

// One direct edit of a task's details (PRD US-02). Every change is checked; any conflict leaves the task as it
// was, and the deadline is never invented: a removed deadline stays removed.
export function editTask(input: EditTaskInput): EditTaskResult {
  const { change } = input;
  const steps: ((task: Task) => Applied)[] = [
    (task) => applyText(task, "title", change.title),
    (task) => applyText(task, "category", change.category),
    (task) => (change.priority === undefined ? ok(task) : ok({ ...task, priority: change.priority })),
    (task) => applyEstimate(task, change.estimatedMinutes),
    (task) => applyDeadline(task, change.deadline, input),
    (task) => applyGoal(task, change.goalId, input.goals),
  ];
  let task = input.task;
  for (const step of steps) {
    const applied = step(task);
    if (applied.kind === "conflict") return applied;
    task = applied.task;
  }
  return editable(task) === editable(input.task) ? { kind: "unchanged" } : { kind: "edited", task };
}
