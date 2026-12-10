import { z } from "zod";
import { MAX_TEXT_LENGTH } from "@/server/preferences/input";

const localDateTime = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  localTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

// A local date and time that must both be given, for a block's new start or end.
const exactLocalDateTime = z.object({ localDate: localDateTime.shape.localDate, localTime: hhmm });

// One change to the saved plan the message asks for (#17). Blocks and tasks are named by their number in the
// lists the prompt gives; the application checks every change with the same rules as a direct edit.
const planChange = z.object({
  action: z
    .enum(["move-block", "remove-block", "edit-task"])
    .describe("move-block: new time for a scheduled block; remove-block: drop it; edit-task: change a task's details"),
  blockIndex: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("move-block and remove-block: number of the block in the scheduled time blocks"),
  taskIndex: z.number().int().min(0).optional().describe("edit-task: number of the task in the open tasks"),
  start: exactLocalDateTime.optional().describe("move-block: new local start"),
  end: exactLocalDateTime
    .optional()
    .describe("move-block: new local end; keep the block's length unless the user says"),
  title: z.string().min(1).max(200).optional().describe("edit-task: new title, only when the user renames it"),
  deadline: localDateTime.optional().describe("edit-task: new due date the user named"),
  removeDeadline: z.boolean().optional().describe("edit-task: true only when the user says the task has no deadline"),
  estimateMinutes: z.number().int().min(1).optional().describe("edit-task: how long the user now says it takes"),
  priority: z.enum(["low", "medium", "high"]).optional().describe("edit-task: new priority the user named"),
  statedByUser: z
    .boolean()
    .describe(
      "true only when the user named this exact change, such as the new time; false when you chose the value, " +
        "for example 'move it to sometime tomorrow' and you picked the time",
    ),
});

// A preference as the model proposes it: what it says, the kind of work it covers and an optional time of day.
const preferenceProposal = z.object({
  description: z
    .string()
    .min(1)
    .max(MAX_TEXT_LENGTH)
    .describe("The preference in a short sentence, such as 'Interview practice in the evening'"),
  scope: z
    .string()
    .min(1)
    .max(MAX_TEXT_LENGTH)
    .describe("The kind of work it covers, such as 'interview practice'; 'all' when it covers every kind of work"),
  preferredWindow: z
    .object({
      start: hhmm.describe("Local start time, HH:MM"),
      end: hhmm.describe("Local end time, HH:MM, after start"),
    })
    .optional()
    .describe("The time of day it asks for, when it names one"),
});

// Windows of hours the user says they usually work: the same start and end on each listed weekday.
const workingWindows = z.array(
  z.object({
    days: z.array(z.number().int().min(1).max(7)).describe("ISO weekdays, 1 is Monday and 7 is Sunday"),
    start: hhmm.describe("Local start time, HH:MM"),
    end: hhmm.describe("Local end time, HH:MM, after start"),
  }),
);

// The shape the model must return for a captured message. Checked by generateValidated before
// planCapture and applyDeadlineAnswers see it; field descriptions travel to the model inside the derived JSON Schema.
export const captureExtractionSchema = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(["goal", "task"]).describe("goal: a desired outcome; task: one concrete action"),
        title: z
          .string()
          .min(1)
          .describe("Short title of the work in the user's own words and language, without request words"),
        category: z.string().min(1).describe("A short suggested category, such as School, Career or Health"),
        horizon: z.enum(["short", "long"]).optional().describe("Goals only: long for open-ended outcomes"),
        goalIndex: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Tasks only: index in items of the goal this task serves, if the message links them"),
        preferenceIndex: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe(
            "Tasks only: number of the confirmed preference that covers this kind of work, if one clearly does",
          ),
        deadline: localDateTime
          .extend({
            statedByUser: z.boolean().describe("True only if the user gave this date; false for any guess"),
          })
          .optional()
          .describe("Only when the message names a due date"),
        estimate: z
          .object({
            minutes: z.number().int().min(1).describe("How long the task takes, in minutes"),
            statedByUser: z.boolean().describe("True only if the user said how long it takes; false for any guess"),
          })
          .optional()
          .describe("Tasks only, and only when the message says how long the task takes"),
      }),
    )
    .describe("Every new goal or task the message mentions; empty if none"),
  answers: z
    .array(
      z.object({
        questionIndex: z.number().int().min(0).describe("Number of the open question this answers"),
        reply: z
          .enum([
            "gave-date",
            "no-deadline",
            "gave-duration",
            "not-sure",
            "gave-hours",
            "agrees",
            "declines",
            "temporary",
            "recurring",
            "explained",
          ])
          .describe(
            "Deadline questions: gave-date when the user named a date; no-deadline when there is no fixed date or " +
              "the user is unsure. Effort questions: gave-duration when the user said how long it takes; " +
              "not-sure when they do not know. Working-hours questions: gave-hours when the user said when they " +
              "work; not-sure when they do not know. agrees or declines: the user accepts or rejects the " +
              "suggested target date or estimate. Condition questions: temporary when it is only for now; " +
              "recurring when it keeps happening and the user wants plans changed from now on. Difficulty questions: " +
              "explained when the user says what makes the task hard",
          ),
        date: localDateTime.optional().describe("gave-date only: the date the user named"),
        dateKind: z
          .enum(["external", "target"])
          .optional()
          .describe("gave-date only: external when the work is due then; target when the user picked the date"),
        statedByUser: z
          .boolean()
          .describe(
            "Always set. true when the user gave the date, duration or working hours in this message, including by " +
              "picking one of the offered answers; false for vague answers, guesses and agrees, declines or not-sure",
          ),
        endsOn: localDateTime
          .optional()
          .describe("temporary only: the last day the condition lasts, when the user named one"),
        suggestedTarget: localDateTime
          .optional()
          .describe("no-deadline only: a realistic target date after the current date that you suggest"),
        minutes: z.number().int().min(1).optional().describe("gave-duration only: how long the user said, in minutes"),
        suggestedMinutes: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("not-sure on an effort question only: your realistic estimate in minutes"),
        windows: workingWindows
          .optional()
          .describe("Required for gave-hours: every window of hours the user said they usually work"),
        smallerStep: z
          .object({
            title: z.string().min(1).describe("One concrete smaller first action, short, in the user's language"),
            minutes: z
              .number()
              .int()
              .min(1)
              .optional()
              .describe("Your realistic estimate of how long it takes, in minutes"),
          })
          .optional()
          .describe("explained only: a smaller first action you suggest for the task, given the difficulty"),
        blocker: z
          .object({
            note: z.string().min(1).max(MAX_TEXT_LENGTH).describe("What blocks the task, in a short phrase"),
          })
          .optional()
          .describe(
            "explained only, and only when the user says something outside their control blocks the task, such as " +
              "waiting on another person; never for feeling stuck, unsure or tired",
          ),
      }),
    )
    .optional()
    .describe("Only the open questions this message clearly replies to; empty if it only mentions new items"),
  steps: z
    .array(
      z.object({
        goalIndex: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Index in items of the goal from this message that the step serves"),
        existingGoalIndex: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("Number of the active goal the user asked to break down, from the prompt's list"),
        title: z.string().min(1).describe("One concrete step, short, in the user's own language"),
        minutes: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Your realistic estimate of how long the step takes, in minutes"),
      }),
    )
    .optional()
    .describe("Concrete next steps you propose for a goal, for the user to review; empty if none"),
  stuck: z
    .array(
      z.object({
        taskIndex: z.number().int().min(0).describe("Number of the open task the user is stuck on, from the list"),
      }),
    )
    .optional()
    .describe("Listed open tasks the user says they are stuck on or cannot start; empty if none"),
  commitments: z
    .array(
      z.object({
        title: z
          .string()
          .max(MAX_TEXT_LENGTH)
          .describe("What the commitment is, in the user's words, such as 'Seminar'"),
        localDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe("The local date, YYYY-MM-DD"),
        start: hhmm.describe("Local start time, HH:MM"),
        end: hhmm.describe("Local end time, HH:MM, after start on the same day"),
      }),
    )
    .optional()
    .describe(
      "One-time fixed commitments the user states with a date, a start and an end, such as a seminar; empty if none",
    ),
  workingHours: z
    .object({
      windows: workingWindows.describe("Every window of hours the user said they usually work"),
      statedByUser: z.boolean().describe("true only when the user named these hours; false for any guess"),
    })
    .optional()
    .describe("When the user usually works, when the message says so and answers no working-hours question"),
  preferences: z
    .array(preferenceProposal)
    .optional()
    .describe("Only how the user plainly says they like to work from now on; never a guess"),
  conditions: z
    .array(
      z.object({
        description: z
          .string()
          .min(1)
          .max(MAX_TEXT_LENGTH)
          .describe("The condition in the user's words, such as 'slept badly'"),
        proposal: preferenceProposal.describe(
          "One concrete preference you would suggest if the condition keeps happening",
        ),
      }),
    )
    .optional()
    .describe(
      "Conditions the user describes that could change plans, such as 'I slept badly', when they did not say " +
        "whether it is only now or keeps happening",
    ),
  planChanges: z
    .array(planChange)
    .optional()
    .describe("Only changes to scheduled blocks or open tasks listed in the prompt that the message asks for"),
});

export type CaptureExtractionOutput = z.infer<typeof captureExtractionSchema>;

export function captureSystemPrompt(): string {
  return [
    "You extract goals and tasks from one message a user sends to a planning assistant.",
    "Return every goal or task the message mentions, and nothing the message does not mention.",
    "A goal is a desired outcome (land an internship); a task is one concrete action (submit lab 5). Work the user",
    "will finish by a date they name, such as 'finish my thesis draft by December 20', is a task, and any goal or",
    "task the message gives a date for keeps that date as its deadline.",
    "Never invent a deadline. Include one only when the message names a date or day; resolve relative",
    "days such as 'Thursday' against the current local date given in the prompt, and set statedByUser",
    "to true only when the user said it. Keep titles in the user's language. Include an estimate only when",
    "the user says how long a task takes.",
    "A title names the work itself, without request words such as 'plan' or 'remind me to', the duration or the",
    "date: 'Plan 1 hour of mock interview practice for the Meta internship' is 'Mock interview practice for the Meta",
    "internship'.",
    "If the prompt lists open questions, add an answer only for a question the message clearly replies to:",
    "it names a date, a duration or working hours for that question, says there is no fixed date or the user",
    "is unsure, or accepts or rejects the suggested target or estimate. A message that only mentions new goals",
    "or tasks answers no question, even while questions are open; never treat silence about a question as an",
    "answer. A date, duration or working hours the message gives for a goal or task in items belong to that item",
    "only, never also to an open question about another task, even when the titles are similar. An answer is",
    "not a new task. An update on work the user already planned, such as progress, something that is hard or a",
    "reply to a check-in, is not a new goal or task either: leave it out of items.",
    "When the user states a one-time fixed commitment with a date, a start and an end, such as 'a seminar on Tuesday",
    "December 15 from 2 pm to 4 pm', add it to commitments, not to items, resolving relative days the same way.",
    "Leave out a commitment without a date or times, one the user is not sure of, and one that repeats, such as a",
    "class every Tuesday.",
    "When the message says when the user usually works, such as 'I usually work weekdays 9 am to 6 pm', and answers",
    "no working-hours question, put them in workingHours, not in preferences or commitments. They replace the saved",
    "hours, so add workingHours only when the message gives the whole usual week, not a change to one day.",
    "When the user has no fixed date, suggest a realistic target date;",
    "when the user does not know how long a task takes, suggest a realistic estimate in minutes.",
    "Add a preference only when the user plainly states how they like to work from now on. When the user describes",
    "a condition such as poor sleep or low energy without saying whether it keeps happening, add it to conditions",
    "with one concrete preference you would suggest if it does; never turn it into a preference yourself.",
    "Answer a condition question only when the user says whether it is only for now or keeps happening.",
    "If the prompt lists confirmed preferences, set preferenceIndex on a task only when that preference clearly",
    "covers the task's kind of work.",
    "If the prompt lists scheduled time blocks or open tasks and the message asks to move, remove or change one of",
    "them, add a planChange naming it by its number; a change to an existing task is never a new item. Resolve days",
    "and times against the current local date. Set statedByUser to true only when the user named the exact change.",
    "A move-block always has start and end: when the user names no exact time, such as 'to the evening', choose one",
    "that fits what they asked and set statedByUser to false.",
    "Never change anything the message does not ask about.",
    "When the message adds a goal and names no tasks for it, or the user asks to break down one of the listed active",
    "goals, propose 2 to 5 concrete next steps for that goal in steps, each with your realistic estimate in minutes.",
    "Steps are suggestions the user reviews: never put them in items and never give them a deadline.",
    "When the user says they are stuck on, or cannot start, one of the listed open tasks, add it to stuck and add no",
    "steps or other suggestions for it in this message: the assistant first asks what makes it hard.",
    "Answer a difficulty question with explained when the message says what makes the task hard. Then set",
    "smallerStep to one concrete smaller first action you suggest, and set blocker only when the user says something",
    "outside their control blocks the task, such as waiting on another person.",
  ].join(" ");
}

// An open question as the model sees it: its topic, the task's title and any suggestion awaiting agreement.
export interface OpenQuestionPrompt {
  topic: "deadline" | "effort" | "availability" | "condition" | "difficulty";
  taskTitle: string;
  // Condition questions only: the condition and the preference proposed if it keeps happening.
  condition?: string;
  proposal?: string;
  suggestedTarget?: string;
  suggestedMinutes?: number;
}

function questionLine(question: OpenQuestionPrompt): string {
  switch (question.topic) {
    case "deadline":
      return (
        `When is "${question.taskTitle}" due?` +
        (question.suggestedTarget === undefined ? "" : ` Suggested target: ${question.suggestedTarget}.`)
      );
    case "effort":
      return (
        `How long will "${question.taskTitle}" take?` +
        (question.suggestedMinutes === undefined ? "" : ` Suggested estimate: ${question.suggestedMinutes} minutes.`)
      );
    case "availability":
      return `When does the user usually work (asked to schedule "${question.taskTitle}")?`;
    case "condition":
      return `Is "${question.condition}" only for today, or does it keep happening? If it keeps happening: ${question.proposal}.`;
    case "difficulty":
      return `What makes "${question.taskTitle}" hard (the user said they are stuck on it)?`;
  }
}

export function capturePrompt(
  text: string,
  localNow: string,
  timeZone: string,
  openQuestions: OpenQuestionPrompt[] = [],
  preferences: string[] = [],
  // Titles of the user's active goals, which steps may be proposed for (#18).
  goals: string[] = [],
  plan: { blocks: string[]; tasks: string[] } = { blocks: [], tasks: [] },
): string {
  const numbered = (lines: string[]) => lines.map((line, index) => `${index}. ${line}`).join("\n");
  const section = (title: string, lines: string[]) => (lines.length === 0 ? "" : `\n${title}:\n${numbered(lines)}`);
  const questions = section("Open questions", openQuestions.map(questionLine));
  const confirmed = section("Confirmed preferences", preferences);
  const active = section("Active goals", goals);
  const blocks = section("Scheduled time blocks", plan.blocks);
  const tasks = section("Open tasks", plan.tasks);
  return `Current local date and time: ${localNow} (${timeZone}).${questions}${confirmed}${active}${blocks}${tasks}\nMessage: ${text}`;
}
