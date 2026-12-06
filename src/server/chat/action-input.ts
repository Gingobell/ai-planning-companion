import { z } from "zod";
import { instant, recordId } from "@/server/input-schemas";

// Server actions are public endpoints: anyone signed in can call them with any arguments, not only through the
// chat page. Every argument is checked here before it reaches captureMessage (security review of #72).

export type ParsedInput<T> = { kind: "ok"; value: T } | { kind: "invalid"; error: string };

export interface MessageInput {
  text: string;
  messageId: string;
}

export interface QuestionAnswerInput extends MessageInput {
  questionId: string;
  reply: "agrees" | "declines" | "temporary" | "recurring";
}

export interface BlockAnswerInput extends MessageInput {
  blockId: string;
  start: string;
  reply: "accept" | "another-time";
}

export interface PlanChangesAnswerInput extends MessageInput {
  proposalId: string;
  reply: "confirm" | "decline";
}

export const MAX_MESSAGE_LENGTH = 2000;
const SOMETHING_WRONG = "Something went wrong. Please try again.";

const messageId = z.uuid();

const messageSchema = z.object({ text: z.string(), messageId });
const questionAnswerSchema = z.object({
  label: z.string(),
  messageId,
  questionId: recordId,
  reply: z.enum(["agrees", "declines", "temporary", "recurring"]),
});
const blockAnswerSchema = z.object({
  label: z.string(),
  messageId,
  blockId: recordId,
  start: instant,
  reply: z.enum(["accept", "another-time"]),
});

const planChangesAnswerSchema = z.object({
  label: z.string(),
  messageId,
  proposalId: recordId,
  reply: z.enum(["confirm", "decline"]),
});

// The text is shown as the user's message, so it must say something and stay within the composer's limit.
function checkedText(raw: string): ParsedInput<string> {
  const text = raw.trim();
  if (text === "") return { kind: "invalid", error: "Type a message first." };
  if (text.length > MAX_MESSAGE_LENGTH) {
    return { kind: "invalid", error: `Messages can be up to ${MAX_MESSAGE_LENGTH} characters.` };
  }
  return { kind: "ok", value: text };
}

// Wrong types or shapes never come from the page, so they get one plain message without details.
function parse<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  text: (parsed: z.infer<S>) => string,
  build: (parsed: z.infer<S>, text: string) => T,
): ParsedInput<T> {
  const result = schema.safeParse(input);
  if (!result.success) return { kind: "invalid", error: SOMETHING_WRONG };
  const checked = checkedText(text(result.data));
  return checked.kind === "ok" ? { kind: "ok", value: build(result.data, checked.value) } : checked;
}

export function parseMessage(input: unknown): ParsedInput<MessageInput> {
  return parse(
    messageSchema,
    input,
    (parsed) => parsed.text,
    (parsed, text) => ({ text, messageId: parsed.messageId }),
  );
}

export function parseQuestionAnswer(input: unknown): ParsedInput<QuestionAnswerInput> {
  return parse(
    questionAnswerSchema,
    input,
    (parsed) => parsed.label,
    ({ messageId: id, questionId, reply }, text) => ({ text, messageId: id, questionId, reply }),
  );
}

export function parseBlockAnswer(input: unknown): ParsedInput<BlockAnswerInput> {
  return parse(
    blockAnswerSchema,
    input,
    (parsed) => parsed.label,
    ({ messageId: id, blockId, start, reply }, text) => ({ text, messageId: id, blockId, start, reply }),
  );
}

export function parsePlanChangesAnswer(input: unknown): ParsedInput<PlanChangesAnswerInput> {
  return parse(
    planChangesAnswerSchema,
    input,
    (parsed) => parsed.label,
    ({ messageId: id, proposalId, reply }, text) => ({ text, messageId: id, proposalId, reply }),
  );
}
