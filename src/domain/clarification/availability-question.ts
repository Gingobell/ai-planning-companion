import type { Id, IsoWeekday, OpenQuestion, User, WeeklyAvailability } from "@/domain/records";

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

// Working hours a message states without answering a working-hours question, such as with a new task (#108).
export interface StatedHours {
  windows: StatedWindow[];
  statedByUser: boolean;
}

export interface AvailabilityAnswerChanges {
  user?: User;
  questions: OpenQuestion[];
  followUps: OpenQuestion[];
}

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const isWeekday = (day: number): day is IsoWeekday => Number.isInteger(day) && day >= 1 && day <= 7;

// "HH:MM" strings with leading zeros compare in time order.
const isValidWindow = (window: StatedWindow) =>
  window.days.length > 0 &&
  window.days.every(isWeekday) &&
  HH_MM.test(window.start) &&
  HH_MM.test(window.end) &&
  window.start < window.end;

function weeklyAvailability(windows: StatedWindow[]): WeeklyAvailability {
  const weekly: WeeklyAvailability = {};
  for (const { days, start, end } of windows) for (const day of days) (weekly[day] ??= []).push({ start, end });
  for (const day of Object.values(weekly)) day.sort((a, b) => (a.start < b.start ? -1 : 1));
  return weekly;
}

// Turns the answer to the "when do you usually work" question into the user's weekly availability
// (PRD Section 7: availability is never invented). Anything not stated, or any invalid window, asks again.
export function applyAvailabilityAnswers(
  answers: AvailabilityAnswer[],
  context: { questions: OpenQuestion[]; user: User; statedHours?: StatedHours },
): AvailabilityAnswerChanges {
  const changes: AvailabilityAnswerChanges = { questions: [], followUps: [] };
  const seen = new Set<number>();
  for (const answer of answers) {
    const question = context.questions[answer.questionIndex];
    if (seen.has(answer.questionIndex) || question?.topic !== "availability" || question.status !== "open") continue;
    seen.add(answer.questionIndex);
    const windows = answer.windows ?? [];
    if (
      answer.reply !== "gave-hours" ||
      answer.statedByUser !== true ||
      windows.length === 0 ||
      !windows.every(isValidWindow)
    ) {
      changes.followUps.push(question);
      continue;
    }
    changes.user = { ...context.user, availability: weeklyAvailability(windows) };
    changes.questions.push({ ...question, status: "answered" });
  }
  // Hours the message states without answering the question, such as with a new task, are saved by the same rules
  // and answer every open working-hours question, so none is asked again (#108). An answer's hours come first.
  const stated = context.statedHours;
  if (
    changes.user === undefined &&
    stated?.statedByUser === true &&
    stated.windows.length > 0 &&
    stated.windows.every(isValidWindow)
  ) {
    changes.user = { ...context.user, availability: weeklyAvailability(stated.windows) };
    const open = context.questions.filter((q) => q.topic === "availability" && q.status === "open");
    changes.questions = open.map((q) => ({ ...q, status: "answered" }));
    changes.followUps = [];
  }
  return changes;
}
