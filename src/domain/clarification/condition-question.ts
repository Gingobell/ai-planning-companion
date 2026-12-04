import type { Id, OpenQuestion, Preference, TemporaryContext } from "@/domain/records";

// The preference a "from now on" answer would confirm, as the model proposed it.
export type ProposedPreference = NonNullable<OpenQuestion["proposedPreference"]>;

// A condition the user described, such as "I slept badly", as the model read it.
export interface ExtractedCondition {
  description: string;
  // When the condition ends, if the user named a period; otherwise the end of their local day.
  endsAt?: string;
  proposal: ProposedPreference;
}

export const conditionQuestionId = (messageId: Id, index: number): Id => `${messageId}:condition:${index}`;

export interface ConditionQuestionContext {
  userId: Id;
  messageId: Id;
  now: string;
  timeZone: string;
}

export function conditionQuestions(
  conditions: ExtractedCondition[],
  context: ConditionQuestionContext,
): OpenQuestion[] {
  void conditions;
  void context;
  throw new Error("not implemented");
}

export interface ConditionAnswer {
  questionIndex: number;
  reply: "temporary" | "recurring";
  // Temporary only: when the user said the condition ends, if they named a period.
  endsAt?: string;
}

export interface ConditionAnswerChanges {
  questions: OpenQuestion[];
  contexts: TemporaryContext[];
  preferences: Preference[];
  // Proposals not saved because the user corrected or removed the same preference before.
  rejected: ProposedPreference[];
}

export interface ConditionAnswerContext {
  questions: OpenQuestion[];
  preferences: Preference[];
  userId: Id;
  now: string;
  timeZone: string;
}

export function applyConditionAnswers(
  answers: ConditionAnswer[],
  context: ConditionAnswerContext,
): ConditionAnswerChanges {
  void answers;
  void context;
  throw new Error("not implemented");
}
