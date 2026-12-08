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

export const MAX_STEPS_PER_GOAL = 5;

export function planGoalSteps(steps: ProposedStep[], context: GoalStepsContext): Task[] {
  void steps;
  void context;
  return [];
}
