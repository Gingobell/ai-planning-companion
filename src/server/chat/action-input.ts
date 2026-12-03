// Server actions are public endpoints: anyone signed in can call them with any arguments, not only through the
// chat page. Every argument is checked here before it reaches captureMessage (security review of #72).

export type ParsedInput<T> = { kind: "ok"; value: T } | { kind: "invalid"; error: string };

export interface MessageInput {
  text: string;
  messageId: string;
}

export interface QuestionAnswerInput extends MessageInput {
  questionId: string;
  reply: "agrees" | "declines";
}

export interface BlockAnswerInput extends MessageInput {
  blockId: string;
  start: string;
  reply: "accept" | "another-time";
}

export function parseMessage(input: unknown): ParsedInput<MessageInput> {
  void input;
  return { kind: "invalid", error: "" };
}

export function parseQuestionAnswer(input: unknown): ParsedInput<QuestionAnswerInput> {
  void input;
  return { kind: "invalid", error: "" };
}

export function parseBlockAnswer(input: unknown): ParsedInput<BlockAnswerInput> {
  void input;
  return { kind: "invalid", error: "" };
}
