import { z } from "zod";

// One question the reply asks, in the order the reply asks them.
export type ReplyQuestion =
  | { topic: "deadline"; task: string; suggestedTarget?: string }
  | { topic: "effort"; task: string; suggestedEstimate?: string }
  | { topic: "availability"; task: string };

// Only structured facts that were already saved or decided; the model words them and adds nothing.
export interface ReplyFacts {
  userMessage: string;
  saved: { goals: string[]; tasks: { title: string; due?: string }[] };
  deadlinesSet: { task: string; due: string; kind: "due date" | "agreed target" }[];
  estimatesSet: { task: string; duration: string; kind: "your estimate" | "my estimate" }[];
  workingHoursSet?: string;
  // Proposed blocks wait for Accept; booked blocks were just accepted.
  blocksProposed: { task: string; when: string }[];
  blocksBooked: { task: string; when: string }[];
  // The user pressed Accept, but the time was no longer free; a new proposal may follow in blocksProposed.
  blocksNotBooked: { task: string; when: string; reason: string }[];
  // Tasks with a deadline for which no block fits in the user's working hours before it.
  noFit: { task: string; reason: "deadline passed" | "no free time before the deadline" }[];
  questions: ReplyQuestion[];
}

export const replySchema = z.object({
  reply: z.string().min(1).max(1200).describe("The whole reply shown to the user"),
  questions: z
    .array(z.string().min(1).max(300))
    .describe(
      "Exactly one entry per entry of the questions field, in order, worded as in the reply; empty when it is empty",
    ),
  answerOptions: z
    .array(z.string().min(1).max(60))
    .max(3)
    .optional()
    .describe("Only when questions includes an availability question: up to 3 short likely answers to it"),
});

export function replySystemPrompt(): string {
  return [
    "You write a planning assistant's short chat reply. Write it in the language of userMessage.",
    "Confirm only what saved, deadlinesSet, estimatesSet, workingHoursSet, blocksProposed, blocksBooked,",
    "blocksNotBooked and noFit contain, keeping titles, dates, times and durations as given; add no other facts, and",
    "never suggest a date or duration that the facts do not give. Present a proposed block as",
    "a suggestion the user can accept, and a noFit entry as a conflict to discuss, without changing the deadline.",
    "A blocksNotBooked entry means the user accepted that time but it was no longer free: say it was not booked and",
    "why, before any new proposal.",
    "Then ask each entry of questions in order. deadline: without suggestedTarget, ask when the task is due and",
    "offer to suggest a target date; with suggestedTarget, propose that date and ask the user to agree. effort:",
    "without suggestedEstimate, ask how long the task will take and offer to estimate it; with suggestedEstimate,",
    "give it as your estimate and ask the user to agree. availability: ask when the user usually works, so blocks",
    "can be planned, and return up to 3 likely answers in answerOptions, such as 'Weekdays 9:00 to 17:00'.",
    "Return each question's wording in questions, one entry per entry of the questions field and nothing else:",
    "a proposed block, a booked block or a conflict is said in reply only, never added to questions. No markdown.",
  ].join(" ");
}

export function replyPrompt(facts: ReplyFacts): string {
  return JSON.stringify(facts);
}
