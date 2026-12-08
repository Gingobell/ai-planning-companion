import type { Id, OpenQuestion, ProgressReport, Task } from "@/domain/records";

// A task the user said they are stuck on, by its number in the list of open tasks the model was shown.
export interface StuckTask {
  taskIndex: number;
}

// The open tasks the model sees, so it can tell which one the user is stuck on.
export const MAX_LISTED_TASKS = 30;

export function listedTasks(tasks: Task[]): Task[] {
  void tasks;
  return [];
}

export interface DifficultyQuestionContext {
  userId: Id;
  messageId: Id;
  // The open tasks in the order the model was shown them (listedTasks).
  listed: Task[];
  // The user's questions before this message, so a task with an open difficulty question is not asked again.
  questions: OpenQuestion[];
}

export function difficultyQuestions(stuck: StuckTask[], context: DifficultyQuestionContext): OpenQuestion[] {
  void stuck;
  void context;
  return [];
}

// The user's answer to a difficulty question, as the model read it.
export interface DifficultyAnswer {
  questionIndex: number;
  reply: "explained";
  // A smaller first action the assistant suggests, with its own estimate in minutes.
  smallerStep?: { title: string; minutes?: number };
  // Set only when the user said something outside their control blocks the task.
  blocker?: { note: string };
}

export interface DifficultyAnswerContext {
  questions: OpenQuestion[];
  tasks: Task[];
  userId: Id;
  now: string;
  maxTitleLength: number;
}

export interface DifficultyAnswerChanges {
  questions: OpenQuestion[];
  // Smaller steps, saved as proposed tasks under the stuck task.
  steps: Task[];
  // Tasks the user reported a blocker for, now blocked, and the reports that record it.
  blocked: Task[];
  reports: ProgressReport[];
}

export function applyDifficultyAnswers(
  answers: DifficultyAnswer[],
  context: DifficultyAnswerContext,
): DifficultyAnswerChanges {
  void answers;
  void context;
  return { questions: [], steps: [], blocked: [], reports: [] };
}
