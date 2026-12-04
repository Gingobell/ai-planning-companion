import type { Goal, Id, ProgressReport, ProgressReportKind, Task, TaskStatus } from "@/domain/records";
import type { SaveResult } from "@/domain/repositories";
import { goalProgress, confirmGoalCompleted, type GoalProgress } from "@/domain/progress/goal-progress";
import { applyProgressReport, correctTaskStatus, type ProgressResult } from "@/domain/progress/task-progress";
import { acceptStep, rejectStep } from "@/domain/progress/step-acceptance";
import { replanReminders, type ApplyContext, type ApplyResult } from "@/server/preferences/apply";

// The work behind each action on the goals page (#37), kept apart from Next.js so it runs in tests on the
// in-memory store. Every read and write goes through the signed-in user's scoped repositories, and every
// change goes through the progress rules (#30) and the step acceptance rules.

const saved: ApplyResult = { status: "saved" };
const error = (message: string): ApplyResult => ({ status: "error", error: message });
const NOT_SAVED = "Not saved, please try again.";
const NOT_FOUND = "This item was not found. Reload the page and try again.";
const STEP_CLOSED = "This step is already done or canceled. Use Correct to change it.";
const ALREADY_ACCEPTED = "This step is already yours, so it cannot be rejected. Cancel it instead.";

const isSaved = (result: SaveResult<unknown>) => result.kind === "saved";

async function saveTask(context: ApplyContext, task: Task): Promise<ApplyResult> {
  return isSaved(await context.repos.tasks.save(task)) ? saved : error(NOT_SAVED);
}

export async function acceptProposedStep(context: ApplyContext, taskId: Id): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(taskId);
  if (task === undefined) return error(NOT_FOUND);
  const result = acceptStep(task);
  return result.kind === "unchanged" ? saved : saveTask(context, result.task);
}

// A rejected suggestion was never the user's own record, so it is deleted instead of canceled.
export async function rejectProposedStep(context: ApplyContext, taskId: Id): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(taskId);
  if (task === undefined) return error(NOT_FOUND);
  const result = rejectStep(task);
  if (result.kind === "refused") return error(ALREADY_ACCEPTED);
  await context.repos.tasks.remove(result.taskId);
  return saved;
}

export async function renameStep(context: ApplyContext, taskId: Id, title: string): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(taskId);
  if (task === undefined) return error(NOT_FOUND);
  return task.title === title ? saved : saveTask(context, { ...task, title });
}

// One report id per version of the task, so the same report sent twice from one page saves once.
const reportIdFor = (task: Task): Id => `${task.id}:report:${task.version}`;

// Saves the report first and the task second; if the task cannot be saved, the report is removed again, so
// the change is saved completely or not at all. Then reminders are replanned, which removes pending
// reminders of a completed or canceled step.
async function saveProgress(
  context: ApplyContext,
  task: Task,
  kind: ProgressReportKind,
  result: ProgressResult,
): Promise<ApplyResult> {
  if (result.kind === "rejected") return error(STEP_CLOSED);
  if (result.kind === "unchanged") return saved;
  const { repos, now } = context;
  const report: Omit<ProgressReport, "userId"> = {
    id: reportIdFor(task),
    version: 0,
    taskId: task.id,
    kind,
    note: "",
    reportedAt: now,
  };
  if (!isSaved(await repos.progressReports.save(report))) return error(NOT_SAVED);
  if (!isSaved(await repos.tasks.save(result.task))) {
    await repos.progressReports.remove(report.id);
    return error(NOT_SAVED);
  }
  const user = await repos.user.get();
  return user === undefined ? error(NOT_SAVED) : replanReminders(context, user);
}

export async function reportStepProgress(
  context: ApplyContext,
  taskId: Id,
  kind: Exclude<ProgressReportKind, "correction">,
): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(taskId);
  if (task === undefined) return error(NOT_FOUND);
  return saveProgress(context, task, kind, applyProgressReport(task, { kind }));
}

export async function correctStep(context: ApplyContext, taskId: Id, status: TaskStatus): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(taskId);
  if (task === undefined) return error(NOT_FOUND);
  return saveProgress(context, task, "correction", correctTaskStatus(task, status));
}

// Only the user's own confirmation completes a goal (PRD Section 6).
export async function confirmGoal(context: ApplyContext, goalId: Id): Promise<ApplyResult> {
  const goal = await context.repos.goals.get(goalId);
  if (goal === undefined) return error(NOT_FOUND);
  const result = confirmGoalCompleted(goal);
  if (result.kind === "unchanged") return saved;
  return isSaved(await context.repos.goals.save(result.goal)) ? saved : error(NOT_SAVED);
}

export interface GoalEntry {
  goal: Goal;
  steps: Task[];
  progress: GoalProgress;
}

export interface GoalsView {
  active: GoalEntry[];
  otherTasks: Task[];
  completed: GoalEntry[];
}

// What the page shows: active goals with their steps (completed steps stay listed), tasks without a goal,
// and completed goals last.
export function goalsView(goals: Goal[], tasks: Task[]): GoalsView {
  const entry = (goal: Goal): GoalEntry => ({
    goal,
    steps: tasks.filter((task) => task.goalId === goal.id),
    progress: goalProgress(goal, tasks),
  });
  return {
    active: goals.filter((goal) => goal.status === "active").map(entry),
    otherTasks: tasks.filter((task) => task.goalId === undefined),
    completed: goals.filter((goal) => goal.status === "completed").map(entry),
  };
}
