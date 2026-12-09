import { Temporal } from "temporal-polyfill";
import { confirmPreference, suggestPreference } from "@/domain/preferences/preference-state";
import { isLocalTime } from "@/domain/reminders/reminder-settings";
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

// A window the model proposes must be real times of one day, start before end; "24:00" or "12:60" would break
// every later scheduling step, so such a proposal is dropped rather than repaired (security review of #20).
export function isValidProposal({ preferredWindow }: ProposedPreference): boolean {
  if (preferredWindow === undefined) return true;
  const { start, end } = preferredWindow;
  return isLocalTime(start) && isLocalTime(end) && start < end;
}

export const conditionQuestionId = (messageId: Id, index: number): Id => `${messageId}:condition:${index}`;

export interface ConditionQuestionContext {
  userId: Id;
  messageId: Id;
  now: string;
  timeZone: string;
}

const isAfter = (a: string, b: string) => Temporal.Instant.compare(a, b) > 0;

// The start of the day after a local date, the exclusive end of a temporary context that lasts through that
// date (activeContexts), or undefined for a date that does not exist.
export function endOfLocalDate(localDate: string, timeZone: string): string | undefined {
  try {
    const date = Temporal.PlainDate.from(localDate, { overflow: "reject" });
    return date.add({ days: 1 }).toZonedDateTime({ timeZone }).toInstant().toString();
  } catch {
    return undefined;
  }
}

// A temporary condition lasts at most this many days (review of #87); a longer one is closer to a preference.
export const MAX_TEMPORARY_DAYS = 14;

function endOfLocalDay(now: string, timeZone: string, daysAhead = 0): string {
  const day = Temporal.Instant.from(now).toZonedDateTimeISO(timeZone).toPlainDate().add({ days: daysAhead });
  return endOfLocalDate(day.toString(), timeZone) ?? now;
}

// An end the user named counts only when it is still ahead, and is cut at the end of the day MAX_TEMPORARY_DAYS
// from now; without one the condition lasts until the day ends.
function endFor(endsAt: string | undefined, now: string, timeZone: string): string {
  if (endsAt === undefined || !isAfter(endsAt, now)) return endOfLocalDay(now, timeZone);
  const latest = endOfLocalDay(now, timeZone, MAX_TEMPORARY_DAYS);
  return isAfter(endsAt, latest) ? latest : endsAt;
}

// One question per condition, asking whether it is temporary or should change plans from now on (PRD US-05).
// Nothing about preferences or plans changes until the user answers.
export function conditionQuestions(
  conditions: ExtractedCondition[],
  context: ConditionQuestionContext,
): OpenQuestion[] {
  const { userId, messageId, now, timeZone } = context;
  return conditions.flatMap((condition, index): OpenQuestion[] =>
    isValidProposal(condition.proposal) ? [question(condition, index)] : [],
  );

  function question(condition: ExtractedCondition, index: number): OpenQuestion {
    return {
      id: conditionQuestionId(messageId, index),
      userId,
      version: 0,
      topic: "condition",
      question: "",
      status: "open",
      condition: condition.description,
      conditionEndsAt: endFor(condition.endsAt, now, timeZone),
      proposedPreference: condition.proposal,
    };
  }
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
  const { userId, now, timeZone } = context;
  const changes: ConditionAnswerChanges = { questions: [], contexts: [], preferences: [], rejected: [] };
  const seen = new Set<number>();
  for (const answer of answers) {
    const question = context.questions[answer.questionIndex];
    if (seen.has(answer.questionIndex) || question?.topic !== "condition" || question.status !== "open") continue;
    seen.add(answer.questionIndex);
    changes.questions.push({ ...question, status: "answered" });
    if (answer.reply === "temporary") {
      // Temporary conditions expire on their own and never become preferences (PRD Section 6).
      changes.contexts.push({
        id: `${question.id}:context`,
        userId,
        version: 0,
        description: question.condition ?? "",
        startsAt: now,
        endsAt: endFor(answer.endsAt ?? question.conditionEndsAt, now, timeZone),
      });
      continue;
    }
    const proposal = question.proposedPreference;
    if (proposal === undefined) continue;
    // "From now on" is the user's confirmation of this exact proposal; the rules refuse one they removed before.
    const suggested = suggestPreference({ id: `${question.id}:preference`, userId, ...proposal }, context.preferences);
    if (suggested.kind === "rejected") {
      changes.rejected.push(proposal);
      continue;
    }
    const confirmed = confirmPreference(suggested.preference);
    if (confirmed.kind !== "rejected") changes.preferences.push(confirmed.preference);
  }
  return changes;
}
