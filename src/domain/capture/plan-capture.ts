import { Temporal } from "temporal-polyfill";
import { isValidMinutes } from "@/domain/clarification/effort-questions";
import type { Deadline, Goal, Id, Task } from "@/domain/records";

// A local date and optional time in the user's time zone, as the user said them.
export interface LocalDateTime {
  localDate: string;
  localTime?: string;
}

// What the model extracted from one chat message. It is a proposal: planCapture decides what is saved.
export interface ExtractedDeadline extends LocalDateTime {
  // False when the model would only be guessing; such deadlines are never saved.
  statedByUser: boolean;
}

export interface ExtractedItem {
  kind: "goal" | "task";
  title: string;
  category: string;
  horizon?: "short" | "long";
  // A task may point at a goal from the same message by its position in `items`.
  goalIndex?: number;
  deadline?: ExtractedDeadline;
  // How long the task takes, in minutes; saved only when the user said it.
  estimate?: { minutes: number; statedByUser: boolean };
  // Tasks only: position in CaptureContext.preferenceScopes of the confirmed preference that applies.
  preferenceIndex?: number;
}

export interface CaptureExtraction {
  items: ExtractedItem[];
}

export interface CaptureContext {
  userId: Id;
  messageId: Id;
  timeZone: string;
  now: string;
  // Scopes of the user's confirmed preferences, in the order the model saw them.
  preferenceScopes?: string[];
}

export interface CapturePlan {
  goals: Goal[];
  tasks: Task[];
}

// Ids come from the message and the item's position, so capturing the same message again
// produces the same records instead of new ones.
export const capturedItemId = (messageId: Id, kind: ExtractedItem["kind"], index: number): Id =>
  `${messageId}:${kind}:${index}`;

const itemId = (context: CaptureContext, kind: ExtractedItem["kind"], index: number): Id =>
  capturedItemId(context.messageId, kind, index);

// The time used when the user names a day but no time: the end of that day.
const END_OF_DAY = "23:59";

// A deadline may be at most this many years ahead. A model date such as year 9999 would make scheduling walk
// millions of days (security review of #14), and no real deadline is that far away.
export const MAX_DEADLINE_YEARS = 10;

// The UTC instant of a local date and optional time the user named, or undefined for an impossible
// date or time, or one more than MAX_DEADLINE_YEARS ahead, which is dropped rather than repaired. A day
// without a time means the end of that day.
export function localDeadlineToInstant(local: LocalDateTime, timeZone: string, now: string): string | undefined {
  try {
    const date = Temporal.PlainDate.from(local.localDate, { overflow: "reject" });
    const latest = Temporal.Instant.from(now)
      .toZonedDateTimeISO(timeZone)
      .toPlainDate()
      .add({ years: MAX_DEADLINE_YEARS });
    if (Temporal.PlainDate.compare(date, latest) > 0) return undefined;
    const time = Temporal.PlainTime.from(local.localTime ?? END_OF_DAY, { overflow: "reject" });
    return date
      .toPlainDateTime(time)
      .toZonedDateTime(timeZone, { disambiguation: "compatible" })
      .toInstant()
      .toString();
  } catch {
    return undefined;
  }
}

// A deadline is kept only when the user stated it and it is a real local date and time; a guess
// is dropped rather than saved (PRD Section 6, "Deadlines").
function statedDeadline(deadline: ExtractedDeadline | undefined, context: CaptureContext): Deadline | undefined {
  if (deadline === undefined || !deadline.statedByUser) return undefined;
  const at = localDeadlineToInstant(deadline, context.timeZone, context.now);
  return at === undefined ? undefined : { at, source: "external" };
}

const withDeadline = (deadline: Deadline | undefined) => (deadline === undefined ? {} : { deadline });

// Same guard as deadlines: only a duration the user said becomes the user's estimate.
const statedEstimate = (estimate: ExtractedItem["estimate"]) =>
  estimate?.statedByUser === true && isValidMinutes(estimate.minutes)
    ? { estimatedMinutes: estimate.minutes, estimateSource: "user" as const }
    : {};

export function planCapture(extraction: CaptureExtraction, context: CaptureContext): CapturePlan {
  const { items } = extraction;
  const goals = items.flatMap((item, index): Goal[] =>
    item.kind === "goal"
      ? [
          {
            id: itemId(context, "goal", index),
            userId: context.userId,
            version: 0,
            title: item.title,
            category: item.category,
            horizon: item.horizon ?? "long",
            ...withDeadline(statedDeadline(item.deadline, context)),
            status: "active",
          },
        ]
      : [],
  );
  // A link counts only when it points at a goal from the same message.
  const goalIdAt = (index: number | undefined) =>
    index !== undefined && items[index]?.kind === "goal" ? itemId(context, "goal", index) : undefined;

  const tasks = items.flatMap((item, index): Task[] => {
    if (item.kind !== "task") return [];
    const goalId = goalIdAt(item.goalIndex);
    // A link counts only when it points at one of the confirmed preferences the model was shown.
    const preferenceScope =
      item.preferenceIndex === undefined ? undefined : context.preferenceScopes?.[item.preferenceIndex];
    return [
      {
        id: itemId(context, "task", index),
        userId: context.userId,
        version: 0,
        title: item.title,
        category: item.category,
        ...(goalId === undefined ? {} : { goalId }),
        ...withDeadline(statedDeadline(item.deadline, context)),
        ...statedEstimate(item.estimate),
        priority: "medium",
        status: "not-started",
        remindersEnabled: false,
        acceptance: "accepted",
        ...(preferenceScope === undefined ? {} : { preferenceScope }),
      },
    ];
  });
  return { goals, tasks };
}
