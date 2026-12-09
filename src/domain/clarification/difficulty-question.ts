import { proposedTask } from "@/domain/capture/goal-steps";
import { applyProgressReport } from "@/domain/progress/task-progress";
import type { Id, OpenQuestion, ProgressReport, Task } from "@/domain/records";

// A task the user said they are stuck on, by its number in the list of open tasks the model was shown.
export interface StuckTask {
  taskIndex: number;
}

// The open tasks the model sees, so it can tell which one the user is stuck on.
export const MAX_LISTED_TASKS = 30;

const isClosed = (task: Task) => task.status === "completed" || task.status === "canceled";
const isOpenTask = (task: Task) => task.acceptance === "accepted" && !isClosed(task);

// Only the titles of accepted, unfinished tasks are sent, in a stable order so the numbers match the answer.
export function listedTasks(tasks: Task[]): Task[] {
  return tasks
    .filter(isOpenTask)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, MAX_LISTED_TASKS);
}

// From the message, so the same task can be asked about again after an earlier question was answered.
export const difficultyQuestionId = (messageId: Id, index: number): Id => `${messageId}:difficulty:${index}`;

export interface DifficultyQuestionContext {
  userId: Id;
  messageId: Id;
  // The open tasks in the order the model was shown them (listedTasks).
  listed: Task[];
  // The user's questions before this message, so a task with an open difficulty question is not asked again.
  questions: OpenQuestion[];
}

// One question per stuck task, asking what makes it hard before anything is suggested (PRD US-03). Nothing about
// the task changes until the user answers.
export function difficultyQuestions(stuck: StuckTask[], context: DifficultyQuestionContext): OpenQuestion[] {
  const asked = new Set(
    context.questions.flatMap((question) =>
      question.topic === "difficulty" && question.status === "open" && question.taskId !== undefined
        ? [question.taskId]
        : [],
    ),
  );
  return stuck.flatMap(({ taskIndex }, index): OpenQuestion[] => {
    const task = context.listed[taskIndex];
    if (task === undefined || asked.has(task.id)) return [];
    asked.add(task.id);
    return [
      {
        id: difficultyQuestionId(context.messageId, index),
        userId: context.userId,
        version: 0,
        taskId: task.id,
        topic: "difficulty",
        question: "",
        status: "open",
      },
    ];
  });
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

// The user's explanation answers the question. A smaller step the assistant suggests is saved as a proposal under
// the task; the task is blocked only when the user reported a blocker, through the progress rules (PRD Section 6).
export function applyDifficultyAnswers(
  answers: DifficultyAnswer[],
  context: DifficultyAnswerContext,
): DifficultyAnswerChanges {
  const { userId, now, maxTitleLength } = context;
  const changes: DifficultyAnswerChanges = { questions: [], steps: [], blocked: [], reports: [] };
  const seen = new Set<number>();
  for (const answer of answers) {
    const question = context.questions[answer.questionIndex];
    if (seen.has(answer.questionIndex) || question?.topic !== "difficulty" || question.status !== "open") continue;
    seen.add(answer.questionIndex);
    changes.questions.push({ ...question, status: "answered" });
    const task = context.tasks.find((candidate) => candidate.id === question.taskId);
    if (task === undefined || isClosed(task)) continue;

    const title = answer.smallerStep?.title.trim() ?? "";
    if (title !== "" && title.length <= maxTitleLength) {
      const minutes = answer.smallerStep?.minutes;
      changes.steps.push(
        proposedTask({
          id: `${question.id}:step`,
          userId,
          title,
          category: task.category,
          parentTaskId: task.id,
          ...(task.goalId === undefined ? {} : { goalId: task.goalId }),
          ...(minutes === undefined ? {} : { minutes }),
        }),
      );
    }

    if (answer.blocker === undefined) continue;
    const result = applyProgressReport(task, { kind: "blocker" });
    if (result.kind !== "updated") continue;
    changes.blocked.push(result.task);
    changes.reports.push({
      id: `${question.id}:report`,
      userId,
      version: 0,
      taskId: task.id,
      kind: "blocker",
      note: answer.blocker.note,
      reportedAt: now,
    });
  }
  return changes;
}
