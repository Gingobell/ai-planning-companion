import type { Id, IsoWeekday, OpenQuestion, User } from "@/domain/records";

export const availabilityQuestionId = (taskId: Id): Id => `${taskId}:availability`;

// Hours the user said they usually work, as the model read them: the same window on each listed weekday.
export interface StatedWindow {
  days: IsoWeekday[];
  start: string;
  end: string;
}

export interface AvailabilityAnswer {
  questionIndex: number;
  reply: "gave-hours" | "not-sure";
  windows?: StatedWindow[];
  // true only when the user named these hours, not when the model assumed them.
  statedByUser?: boolean;
}

export interface AvailabilityAnswerChanges {
  user?: User;
  questions: OpenQuestion[];
  followUps: OpenQuestion[];
}

export function applyAvailabilityAnswers(
  answers: AvailabilityAnswer[],
  context: { questions: OpenQuestion[]; user: User },
): AvailabilityAnswerChanges {
  void answers;
  void context;
  throw new Error("not implemented");
}
