"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import { getLanguageModel } from "@/llm/gemini";
import type { LanguageModel } from "@/llm/language-model";
import {
  parseBlockAnswer,
  parseMessage,
  parsePlanChangesAnswer,
  parseQuestionAnswer,
} from "@/server/chat/action-input";
import { captureMessage, type CaptureMessageInput } from "@/server/chat/capture-message";
import { getCurrentUser } from "@/server/session";

export type SendMessageResult = { status: "saved" } | { status: "error"; error: string };

const UNAVAILABLE = "The assistant can't be reached right now. Your message is kept; please send it again.";

function languageModel(): LanguageModel | undefined {
  try {
    return getLanguageModel();
  } catch {
    // A missing key is a configuration problem; the user only needs to know it did not work.
    return undefined;
  }
}

type Choice = NonNullable<CaptureMessageInput["choice"]>;
type BlockChoice = NonNullable<CaptureMessageInput["blockChoice"]>;
type ChangeChoice = NonNullable<CaptureMessageInput["changeChoice"]>;

// The client sends the same messageId when it retries, so a retry never creates duplicates (PRD Section 7).
async function capture(
  text: string,
  messageId: string,
  buttons: { choice?: Choice; blockChoice?: BlockChoice; changeChoice?: ChangeChoice } = {},
): Promise<SendMessageResult> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const model = languageModel();
  if (model === undefined) return { status: "error", error: UNAVAILABLE };

  const settings = await current.repos.user.get();
  const result = await captureMessage({
    repos: current.repos,
    model,
    userId: current.id,
    messageId,
    text,
    now: Temporal.Now.instant().toString(),
    timeZone: settings?.timeZone ?? "UTC",
    ...buttons,
  });
  refresh();
  switch (result.kind) {
    case "captured":
      return { status: "saved" };
    case "model-unavailable":
      return { status: "error", error: UNAVAILABLE };
    case "save-failed":
      return { status: "error", error: "Your message could not be saved. Please send it again." };
    case "question-closed":
      return { status: "error", error: "That question was already answered." };
    case "model-invalid-output":
      return {
        status: "error",
        error: "The assistant's answer could not be read. Your message is kept; please try again.",
      };
  }
}

// Saves one chat message and what it mentions. Each action checks every argument first (action-input.ts).
export async function sendMessage(input: { text: string; messageId: string }): Promise<SendMessageResult> {
  const parsed = parseMessage(input);
  if (parsed.kind === "invalid") return { status: "error", error: parsed.error };
  return capture(parsed.value.text, parsed.value.messageId);
}

// A button pressed under an open question (DESIGN.md "Cards for decisions"); the label is shown as the
// user's message. The answer is exact, so the model does not have to read it.
export async function answerQuestion(input: {
  label: string;
  messageId: string;
  questionId: string;
  reply: Choice["reply"];
}): Promise<SendMessageResult> {
  const parsed = parseQuestionAnswer(input);
  if (parsed.kind === "invalid") return { status: "error", error: parsed.error };
  const { text, messageId, questionId, reply } = parsed.value;
  return capture(text, messageId, { choice: { questionId, reply } });
}

// Accept or Another time on a proposed time block (DESIGN.md "Cards for decisions"). `start` is the slot the
// user saw, so a resend of the same press acts only once.
export async function answerBlock(input: {
  label: string;
  messageId: string;
  blockId: string;
  start: string;
  reply: BlockChoice["reply"];
}): Promise<SendMessageResult> {
  const parsed = parseBlockAnswer(input);
  if (parsed.kind === "invalid") return { status: "error", error: parsed.error };
  const { text, messageId, blockId, start, reply } = parsed.value;
  return capture(text, messageId, { blockChoice: { blockId, start, reply } });
}

// Apply changes or Keep as is on a list of plan changes made in chat (#17). The list is checked again on the
// latest saved plan before anything is applied.
export async function answerPlanChanges(input: {
  label: string;
  messageId: string;
  proposalId: string;
  reply: ChangeChoice["reply"];
}): Promise<SendMessageResult> {
  const parsed = parsePlanChangesAnswer(input);
  if (parsed.kind === "invalid") return { status: "error", error: parsed.error };
  const { text, messageId, proposalId, reply } = parsed.value;
  return capture(text, messageId, { changeChoice: { proposalId, reply } });
}
