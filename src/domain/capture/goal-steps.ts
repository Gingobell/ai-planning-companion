import { capturedItemId } from "@/domain/capture/plan-capture";
import { isValidMinutes } from "@/domain/clarification/effort-questions";
import type { Goal, Id, Task } from "@/domain/records";

// A step the model proposed for a goal. It is a proposal: planGoalSteps decides what is saved.
export interface ProposedStep {
  // Position in the extraction's items of a goal from the same message.
  goalIndex?: number;
  // Number of one of the user's active goals, in the list the model was shown.
  existingGoalIndex?: number;
  title: string;
  // The assistant's own estimate, in minutes.
  minutes?: number;
}

export interface GoalStepsContext {
  userId: Id;
  messageId: Id;
  // Goals saved from this message.
  newGoals: Goal[];
  // The user's active goals, in the order the model was shown them.
  listedGoals: Goal[];
  // All of the user's tasks, so a goal's existing steps are not proposed again.
  tasks: Task[];
  maxTitleLength: number;
}

// "Manageable next steps" (PRD US-03): a longer list would be another plan to sort through.
export const MAX_STEPS_PER_GOAL = 5;

// Position in the model's list, so a retry of the same message finds the steps it saved before.
const stepId = (messageId: Id, index: number): Id => `${messageId}:step:${index}`;

const sameTitle = (title: string) => title.toLowerCase();

function goalOf({ goalIndex, existingGoalIndex }: ProposedStep, context: GoalStepsContext): Goal | undefined {
  const goal =
    goalIndex !== undefined
      ? context.newGoals.find((candidate) => candidate.id === capturedItemId(context.messageId, "goal", goalIndex))
      : existingGoalIndex === undefined
        ? undefined
        : context.listedGoals[existingGoalIndex];
  return goal?.status === "active" ? goal : undefined;
}

// Turns the steps the model proposed into tasks that wait for the user (PRD US-03). A step is linked to a real,
// active goal, stays "proposed" until the user accepts it, never gets a deadline, and keeps an estimate only as
// the assistant's own (PRD Section 6: suggestions are never user facts).
export function planGoalSteps(steps: ProposedStep[], context: GoalStepsContext): Task[] {
  const titlesByGoal = new Map<Id, Set<string>>();
  const known = (goalId: Id) => {
    let titles = titlesByGoal.get(goalId);
    if (titles === undefined) {
      const existing = context.tasks.filter((task) => task.goalId === goalId).map((task) => sameTitle(task.title));
      titles = new Set(existing);
      titlesByGoal.set(goalId, titles);
    }
    return titles;
  };
  const added = new Map<Id, number>();

  return steps.flatMap((step, index): Task[] => {
    const goal = goalOf(step, context);
    const title = step.title.trim();
    if (goal === undefined || title === "" || title.length > context.maxTitleLength) return [];
    const count = added.get(goal.id) ?? 0;
    const titles = known(goal.id);
    if (count >= MAX_STEPS_PER_GOAL || titles.has(sameTitle(title))) return [];
    titles.add(sameTitle(title));
    added.set(goal.id, count + 1);
    return [
      proposedTask({
        id: stepId(context.messageId, index),
        userId: context.userId,
        title,
        category: goal.category,
        goalId: goal.id,
        ...(step.minutes === undefined ? {} : { minutes: step.minutes }),
      }),
    ];
  });
}

export interface ProposedTaskFields {
  id: Id;
  userId: Id;
  title: string;
  category: string;
  goalId?: Id;
  parentTaskId?: Id;
  // The assistant's own estimate, in minutes; dropped when it is not a valid duration.
  minutes?: number;
}

// A task the assistant suggests, such as a step for a goal (#18) or a smaller step for a task the user is stuck on
// (#19). It waits for the user to accept it, has no deadline or reminders, and keeps an estimate only as the
// assistant's own (PRD Section 6: suggestions are never user facts).
export function proposedTask({ id, userId, title, category, goalId, parentTaskId, minutes }: ProposedTaskFields): Task {
  return {
    id,
    userId,
    version: 0,
    title,
    category,
    ...(goalId === undefined ? {} : { goalId }),
    ...(parentTaskId === undefined ? {} : { parentTaskId }),
    priority: "medium",
    status: "not-started",
    remindersEnabled: false,
    acceptance: "proposed",
    ...(isValidMinutes(minutes) ? { estimatedMinutes: minutes, estimateSource: "assistant" as const } : {}),
  };
}

// Whether a task is a step proposed by the given message.
export const isStepOf = (messageId: Id, task: Task): boolean => task.id.startsWith(`${messageId}:step:`);
