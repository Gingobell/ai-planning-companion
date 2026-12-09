import type { Deadline, Goal, Id, ProgressReport, ProgressReportKind, Task, TaskStatus } from "@/domain/records";
import { Temporal } from "temporal-polyfill";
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
const CHANGED = "This was changed since you opened it. Reload to see the latest version and try again.";
const ALREADY_ACCEPTED = "This step is already yours, so it cannot be rejected. Cancel it instead.";

const isSaved = (result: SaveResult<unknown>) => result.kind === "saved";

async function saveTask(context: ApplyContext, task: Task): Promise<ApplyResult> {
  return isSaved(await context.repos.tasks.save(task)) ? saved : error(NOT_SAVED);
}

// The record and the version the page showed.
export interface ShownRecord {
  id: Id;
  version: number;
}

// A report also carries an id the page made for this click, so a retry saves it once.
export interface ShownReport extends ShownRecord {
  reportId: Id;
}

export async function acceptProposedStep(context: ApplyContext, shown: ShownRecord): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(shown.id);
  if (task === undefined) return error(NOT_FOUND);
  if (task.version !== shown.version) return error(CHANGED);
  const result = acceptStep(task);
  return result.kind === "unchanged" ? saved : saveTask(context, result.task);
}

// A rejected suggestion was never the user's own record, so it is deleted instead of canceled.
export async function rejectProposedStep(context: ApplyContext, shown: ShownRecord): Promise<ApplyResult> {
  const task = await context.repos.tasks.get(shown.id);
  if (task === undefined) return error(NOT_FOUND);
  if (task.version !== shown.version) return error(CHANGED);
  const result = rejectStep(task);
  if (result.kind === "refused") return error(ALREADY_ACCEPTED);
  // Removes only the version the page showed, so a step accepted in another tab meanwhile is kept.
  return (await context.repos.tasks.remove(result.taskId, shown.version)) ? saved : error(CHANGED);
}

// A report the page already sent (a retry) is saved once. A partial or blocked report on a step already in
// that state still records the work session, without changing the step. Saves the report first and the task second; if the task cannot be saved, the report is removed again, so
// the change is saved completely or not at all. Then reminders are replanned, which removes pending
// reminders of a completed or canceled step.
async function saveProgress(
  context: ApplyContext,
  shown: ShownReport,
  kind: ProgressReportKind,
  progress: (task: Task) => ProgressResult,
): Promise<ApplyResult> {
  const { repos, now } = context;
  if ((await repos.progressReports.get(shown.reportId)) !== undefined) return saved;
  const task = await repos.tasks.get(shown.id);
  if (task === undefined) return error(NOT_FOUND);
  if (task.version !== shown.version) return error(CHANGED);
  const result = progress(task);
  if (result.kind === "rejected") return error(STEP_CLOSED);
  if (result.kind === "unchanged" && kind === "correction") return saved;
  const report: Omit<ProgressReport, "userId"> = {
    id: shown.reportId,
    version: 0,
    taskId: task.id,
    kind,
    note: "",
    reportedAt: now,
  };
  if (!isSaved(await repos.progressReports.save(report))) return error(NOT_SAVED);
  if (result.kind === "unchanged") return saved;
  if (!isSaved(await repos.tasks.save(result.task))) {
    await repos.progressReports.remove(report.id);
    return error(NOT_SAVED);
  }
  const user = await repos.user.get();
  return user === undefined ? error(NOT_SAVED) : replanReminders(context, user);
}

export async function reportStepProgress(
  context: ApplyContext,
  shown: ShownReport,
  kind: Exclude<ProgressReportKind, "correction">,
): Promise<ApplyResult> {
  return saveProgress(context, shown, kind, (task) => applyProgressReport(task, { kind }));
}

export async function correctStep(context: ApplyContext, shown: ShownReport, status: TaskStatus): Promise<ApplyResult> {
  return saveProgress(context, shown, "correction", (task) => correctTaskStatus(task, status));
}

// Only the user's own confirmation completes a goal (PRD Section 6).
export async function confirmGoal(context: ApplyContext, shown: ShownRecord): Promise<ApplyResult> {
  const goal = await context.repos.goals.get(shown.id);
  if (goal === undefined) return error(NOT_FOUND);
  if (goal.version !== shown.version) return error(CHANGED);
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
  canceled: GoalEntry[];
}

// What the page shows: active goals with their steps (completed steps stay listed), tasks without a goal,
// then completed and canceled goals.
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
    canceled: goals.filter((goal) => goal.status === "canceled").map(entry),
  };
}

const EMPTY_CATEGORY = "Give the category a name.";

// Categories are suggestions the user can change (PRD US-01). Same version check as every other action here.
export async function changeGoalCategory(
  context: ApplyContext,
  shown: ShownRecord,
  category: string,
): Promise<ApplyResult> {
  const name = category.trim();
  if (name === "") return error(EMPTY_CATEGORY);
  const goal = await context.repos.goals.get(shown.id);
  if (goal === undefined) return error(NOT_FOUND);
  if (goal.version !== shown.version) return error(CHANGED);
  if (goal.category === name) return saved;
  return isSaved(await context.repos.goals.save({ ...goal, category: name })) ? saved : error(NOT_SAVED);
}

// A deadline as the page shows it, in the user's time zone. An agreed date is called a target date, so the
// user can tell it from an external deadline (PRD Section 6).
export function deadlineText(deadline: Deadline | undefined, timeZone: string): string {
  if (deadline === undefined) return "No deadline";
  const when = Temporal.Instant.from(deadline.at)
    .toZonedDateTimeISO(timeZone)
    .toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return `${deadline.source === "external" ? "Due" : "Target date"} ${when}`;
}
