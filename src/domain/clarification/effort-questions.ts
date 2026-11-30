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

// Longest estimate accepted for one task: a day of work. Longer work is broken into steps (#18).
const MAX_MINUTES = 24 * 60;

export const isValidMinutes = (minutes: number | undefined): minutes is number =>
  minutes !== undefined && Number.isInteger(minutes) && minutes > 0 && minutes <= MAX_MINUTES;

const withoutProposal = ({ proposedMinutes, ...question }: OpenQuestion): OpenQuestion => {
  void proposedMinutes;
  return question;
};

type Outcome = { task?: Task; question?: OpenQuestion; followUp?: OpenQuestion };

function outcomeOf(answer: EffortAnswer, question: OpenQuestion, task: Task): Outcome {
  const estimated = (minutes: number, source: "user" | "assistant"): Outcome => ({
    task: { ...task, estimatedMinutes: minutes, estimateSource: source },
    question: { ...withoutProposal(question), status: "answered" },
  });
  switch (answer.reply) {
    case "gave-duration":
      // Same guard as deadlines: a duration the model read into a vague answer is not the user's estimate.
      return answer.statedByUser === true && isValidMinutes(answer.minutes)
        ? estimated(answer.minutes, "user")
        : { followUp: question };
    case "not-sure": {
      if (!isValidMinutes(answer.suggestedMinutes)) return { followUp: question };
      const proposed = { ...question, proposedMinutes: answer.suggestedMinutes };
      return { question: proposed, followUp: proposed };
    }
    case "agrees":
      // An assistant estimate counts only after the user agrees to it, and stays marked as the assistant's.
      return question.proposedMinutes === undefined ? {} : estimated(question.proposedMinutes, "assistant");
    case "declines": {
      const cleared = withoutProposal(question);
      return { question: cleared, followUp: cleared };
    }
  }
}

// Turns answers to open effort questions into record changes (PRD US-01: an estimate is offered for review,
// never taken as a user fact). Answers to unknown, answered or other-topic questions are ignored.
export function applyEffortAnswers(
  answers: EffortAnswer[],
  context: { questions: OpenQuestion[]; tasks: Task[] },
): EffortAnswerChanges {
  const changes: EffortAnswerChanges = { tasks: [], questions: [], followUps: [] };
  const seen = new Set<number>();
  for (const answer of answers) {
    const question = context.questions[answer.questionIndex];
    if (seen.has(answer.questionIndex) || question?.topic !== "effort" || question.status !== "open") continue;
    seen.add(answer.questionIndex);
    const task = context.tasks.find((candidate) => candidate.id === question.taskId);
    if (task === undefined) continue;
    const outcome = outcomeOf(answer, question, task);
    if (outcome.task !== undefined) changes.tasks.push(outcome.task);
    if (outcome.question !== undefined) changes.questions.push(outcome.question);
    if (outcome.followUp !== undefined) changes.followUps.push(outcome.followUp);
  }
  return changes;
}
