import type { Id, OpenQuestion, Task } from "@/domain/records";

export const effortQuestionId = (taskId: Id): Id => `${taskId}:effort`;

// How the user answered an open effort question, as the model read it. It is a proposal:
// applyEffortAnswers decides what changes.
export interface EffortAnswer {
  // Position of the question in the list the model was shown.
  questionIndex: number;
  reply: "gave-duration" | "not-sure" | "agrees" | "declines";
  // gave-duration: the duration the user named, in minutes.
  minutes?: number;
  // gave-duration: true only when the user named it, not when the model guessed one.
  statedByUser?: boolean;
  // not-sure: the assistant's estimate in minutes, saved only as a proposal.
  suggestedMinutes?: number;
}

export interface EffortAnswerChanges {
  tasks: Task[];
  questions: OpenQuestion[];
  followUps: OpenQuestion[];
}

export function applyEffortAnswers(
  answers: EffortAnswer[],
  context: { questions: OpenQuestion[]; tasks: Task[] },
): EffortAnswerChanges {
  void answers;
  void context;
  throw new Error("not implemented");
}
