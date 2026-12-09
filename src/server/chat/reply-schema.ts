import { z } from "zod";

// One question the reply asks, in the order the reply asks them.
export type ReplyQuestion =
  | { topic: "deadline"; task: string; suggestedTarget?: string }
  | { topic: "effort"; task: string; suggestedEstimate?: string }
  | { topic: "availability"; task: string }
  // Whether a condition the user described is only for now, with the preference to plan by if it keeps happening.
  | { topic: "condition"; condition: string; proposal: string }
  // What makes a task hard, asked when the user says they are stuck on it, before any suggestion (#19).
  | { topic: "difficulty"; task: string };

// What the user may choose when work does not fit; the assistant offers these and applies none of them.
// Worded as the end of "you can ...", so the model and the template use the same phrases.
export type NoFitAlternative =
  "take the shorter session I suggest" | "add working hours" | "set a new date yourself" | "cancel the task";

export type NoFit =
  | { task: string; due: string; reason: "deadline passed"; alternatives: NoFitAlternative[] }
  | {
      task: string;
      due: string;
      reason: "not enough free time before the deadline";
      needed: string;
      // Missing when no time at all is free before the deadline.
      longestFree?: string;
      alternatives: NoFitAlternative[];
    };

// Only structured facts that were already saved or decided; the model words them and adds nothing.
export interface ReplyFacts {
  userMessage: string;
  saved: { goals: string[]; tasks: { title: string; due?: string }[] };
  deadlinesSet: { task: string; due: string; kind: "due date" | "agreed target" }[];
  estimatesSet: { task: string; duration: string; kind: "your estimate" | "my estimate" }[];
  workingHoursSet?: string;
  // Preferences the user stated and that were saved, such as "Interview practice in the evening, 18:00 to 21:00".
  preferencesSaved?: string[];
  // Conditions the user said are only for now, and the last day they last, such as "Tue, Nov 24".
  contextsSaved?: { condition: string; through: string }[];
  // Proposals the user confirmed that were not saved, because they corrected or removed the same preference before.
  preferencesNotSaved?: string[];
  // Fixed commitments the user stated in this message and that were saved; no block is planned over them (#104).
  commitmentsSaved?: { title?: string; when: string }[];
  // Proposed blocks wait for Accept; booked blocks were just accepted.
  // shorterSession: the whole task does not fit, so this is the longest free stretch (explained in noFit).
  // preferenceNotMet: the user's preferred hours, such as "18:00 to 21:00", when nothing in them fits.
  blocksProposed: { task: string; when: string; shorterSession?: boolean; preferenceNotMet?: string }[];
  blocksBooked: { task: string; when: string }[];
  // The user pressed Accept, but the time was no longer free; a new proposal may follow in blocksProposed.
  blocksNotBooked: { task: string; when: string; reason: string }[];
  // Tasks with a deadline for which the whole estimate does not fit in the user's working hours before it, with
  // the facts that explain why and what the user may choose instead. The deadline itself never changes.
  noFit: NoFit[];
  questions: ReplyQuestion[];
  // Changes to the saved plan asked for in chat (#17), each worded as done, such as 'Moved "Lab 5" from ... to
  // ...'. planChanged was saved and can be undone; planChangesProposed waits for Apply changes; planChangesRefused
  // was not saved, with the reason; planKeptAsIs means the user dropped a listed change; planChangeUnclear means
  // the message asked for a change the app could not read (such as a move with no new time), so nothing changed.
  planChanged?: string[];
  planChangesProposed?: string[];
  planChangesRefused?: { item: string; reason: string }[];
  planKeptAsIs?: boolean;
  planChangeUnclear?: boolean;
  // Steps the assistant proposed for a goal, each with its own estimate when it made one, such as "1 hour". They
  // wait on the Goals page for the user to accept, edit or reject them (#18).
  stepsProposed?: { goal: string; steps: { title: string; estimate?: string }[] }[];
  // The message answered today's check-in (#23 R8), so the reply thanks the user for the update.
  checkInAnswered?: boolean;
  // Answers to difficulty questions (#19): the task, the smaller step the assistant proposed for it, if any, with its
  // own estimate, and whether the task was marked blocked because the user reported a blocker.
  difficultyAnswers?: { task: string; smallerStep?: { title: string; estimate?: string }; blocked?: true }[];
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
    "Confirm only what saved, deadlinesSet, estimatesSet, workingHoursSet, preferencesSaved, blocksProposed,",
    "blocksBooked, blocksNotBooked, noFit, stepsProposed, difficultyAnswers and commitmentsSaved contain, keeping titles, dates, times and durations as given; add no other facts, and",
    "never suggest a date or duration that the facts do not give. Present a proposed block as",
    "a suggestion the user can accept. Explain each noFit entry as a conflict with its facts: the deadline passed;",
    "or the task needs `needed` while the longest free stretch before the deadline is `longestFree` (when longestFree",
    "is missing, no time at all is free). Say the deadline was not changed, then offer only its alternatives, as the",
    "user's choice, in a natural sentence such as 'you can add working hours or set a new date yourself'. Keep every",
    "deadline as given: never suggest or set a deadline. A blocksProposed entry with shorterSession is the shorter",
    "session for that noFit entry. Only for a blocksProposed entry that has preferenceNotMet, first say that no time",
    "in those preferred hours fits before the deadline; never mention preferred hours otherwise.",
    "A blocksNotBooked entry means the user accepted that time but it was no longer free: say it was not booked and",
    "why, before any new proposal.",
    "Then ask each entry of questions in order. Never ask for a deadline, duration or working hours that questions",
    "does not list. deadline: without suggestedTarget, ask when the task is due and",
    "offer to suggest a target date; with suggestedTarget, propose that date and ask the user to agree. effort:",
    "without suggestedEstimate, ask how long the task will take and offer to estimate it; with suggestedEstimate,",
    "give it as your estimate and ask the user to agree. availability: ask when the user usually works, so blocks",
    "can be planned, and return up to 3 likely answers in answerOptions, such as 'Weekdays 9:00 to 17:00'.",
    "condition: ask these two sentences in the user's language, with the entry's condition as CONDITION and its",
    "proposal as PROPOSAL, worded naturally: 'Is CONDITION just for today, or does it keep happening? If it keeps",
    "happening, I can plan this way from now on: PROPOSAL.' Change nothing yet.",
    "Say each preferencesSaved entry is remembered.",
    "For each contextsSaved entry, say it is noted only through that day and future plans stay as they are. For each",
    "preferencesNotSaved entry, say it was not saved because the user removed or corrected it before.",
    "Say each commitmentsSaved entry is saved as a fixed commitment and no time block will be planned over it.",
    "Only when planChanged has entries, tell the user each change you made, in your own words, then say this",
    "sentence in the user's language, addressed to them: 'You can undo this until your next change.' Present",
    "planChangesProposed as a list the user can apply or keep as is, and say nothing changed yet. For each",
    "planChangesRefused entry, name its item, say it was not changed, and give its reason in your own words.",
    "When planKeptAsIs is true, say the plan was kept as it is. When planChangeUnclear is true, say you could",
    "not tell which change to the plan the user meant, nothing changed, and ask them to name the session or task and",
    "the new time.",
    "Present each stepsProposed entry as suggested steps for its goal, giving each step's estimate as your own, such as",
    "'my estimate: 1 hour', then say this sentence in the user's language, addressed to them: 'You can accept,",
    "edit or reject each step on the Goals page; nothing is planned until you accept one.'",
    "When checkInAnswered is true, the message answers today's check-in: thank the user for the update in one",
    "short sentence, and never say that nothing was found or saved.",
    "difficulty: ask only what makes the task hard right now; give no advice, step or suggestion in that reply.",
    "For each difficultyAnswers entry, thank the user for explaining. Present its smallerStep as a suggested smaller",
    "first step, giving its estimate as your own, then say this sentence in the user's language, addressed to them:",
    "'You can accept or reject it on the Goals page; nothing changes until you accept it.' When blocked is true, say",
    "this sentence in the user's language with the task's title as TASK: 'I marked TASK as blocked; you can change",
    "that on the Goals page.'",
    "Return each question's wording in questions, one entry per entry of the questions field and nothing else:",
    "a proposed block, a booked block or a conflict is said in reply only, never added to questions. No markdown.",
  ].join(" ");
}

export function replyPrompt(facts: ReplyFacts): string {
  return JSON.stringify(facts);
}
