// Shared record types for every area. Each record type is defined only here.
// Instants are ISO 8601 strings in UTC; local wall-clock values are "HH:MM" in the user's time zone.

export type Id = string;

// Time values shared by records and the scheduling rules.
// TimeInterval holds UTC instants; LocalWindow holds "HH:MM" wall-clock times; IsoWeekday 1 is Monday.
export interface TimeInterval {
  start: string;
  end: string;
}

export interface LocalWindow {
  start: string;
  end: string;
}

export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type WeeklyAvailability = Partial<Record<IsoWeekday, LocalWindow[]>>;

// Every saved record carries a version so a stale edit never overwrites a newer change.
export interface Versioned {
  version: number;
}

export interface OwnedRecord extends Versioned {
  id: Id;
  userId: Id;
}

// Present while reminders are paused; without `until` the pause lasts until the user resumes.
export interface ReminderPause {
  until?: string;
}

export interface User extends Versioned {
  id: Id;
  timeZone: string;
  availability: WeeklyAvailability;
  checkInTimes: string[];
  quietHours?: LocalWindow;
  remindersPause?: ReminderPause;
}

// A deadline is external or agreed with the user, never invented by the assistant.
export interface Deadline {
  at: string;
  source: "external" | "agreed";
}

export type GoalStatus = "active" | "completed" | "canceled";

export interface Goal extends OwnedRecord {
  title: string;
  category: string;
  horizon: "short" | "long";
  deadline?: Deadline;
  status: GoalStatus;
}

export type TaskStatus = "not-started" | "in-progress" | "blocked" | "completed" | "canceled";

export interface Task extends OwnedRecord {
  title: string;
  category: string;
  goalId?: Id;
  parentTaskId?: Id;
  deadline?: Deadline;
  priority: "low" | "medium" | "high";
  estimatedMinutes?: number;
  estimateSource?: "user" | "assistant";
  status: TaskStatus;
  // Users choose which tasks get reminders; off unless the user turns it on.
  remindersEnabled: boolean;
  // Steps the assistant suggests stay "proposed" until the user accepts them.
  acceptance: "proposed" | "accepted";
  // The scope of the confirmed preference that applies to this task, picked in chat and checked by the app.
  preferenceScope?: string;
}

export interface TimeBlock extends OwnedRecord, TimeInterval {
  taskId: Id;
  status: "proposed" | "accepted";
}

export interface FixedCommitment extends OwnedRecord, TimeInterval {
  title?: string;
}

export type PreferenceStatus = "tentative" | "confirmed" | "corrected" | "removed";

export interface Preference extends OwnedRecord {
  description: string;
  scope: string;
  preferredWindow?: LocalWindow;
  status: PreferenceStatus;
  source: "user-stated" | "confirmed-inference";
  // Set when this preference is corrected, so the replaced version is never restored.
  supersededBy?: Id;
}

export interface TemporaryContext extends OwnedRecord {
  description: string;
  startsAt: string;
  endsAt: string;
}

export interface Reminder extends OwnedRecord {
  kind: "task" | "check-in";
  taskId?: Id;
  timeBlockId?: Id;
  scheduledFor: string;
  status: "pending" | "delivered" | "canceled";
  // Stable key so a delivery retry never creates a duplicate reminder.
  deliveryKey: string;
  // Check-ins only. Delivered without answeredAt means unanswered, which leaves progress unknown.
  answeredAt?: string;
}

export interface Message extends OwnedRecord {
  // One chat per local day in the user's time zone, as "YYYY-MM-DD".
  chatDate: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
}

// What an open question asks about: a task's deadline, how long it takes, when the user usually works, whether a
// condition keeps happening, or what makes a task hard when the user feels stuck.
export type OpenQuestionTopic = "deadline" | "effort" | "availability" | "condition" | "difficulty";

export interface OpenQuestion extends OwnedRecord {
  taskId?: Id;
  topic: OpenQuestionTopic;
  question: string;
  status: "open" | "answered";
  // A target date the assistant suggested and the user has not agreed to yet; never a deadline by itself.
  proposedDeadline?: string;
  // An effort estimate the assistant suggested, in minutes; saved on the task only after the user agrees.
  proposedMinutes?: number;
  // Likely answers the assistant offered, shown as a numbered list under the question.
  answerOptions?: string[];
  // The assistant reply that last asked this question, so its answers show under that reply.
  askedIn?: Id;
  // Condition questions only: the condition in the user's words, such as "slept badly", when a "just today"
  // answer would end, and the preference a "from now on" answer would confirm.
  condition?: string;
  conditionEndsAt?: string;
  proposedPreference?: Pick<Preference, "description" | "scope" | "preferredWindow">;
}

export type ProgressReportKind = "partial" | "blocker" | "completed" | "correction";

export interface ProgressReport extends OwnedRecord {
  taskId: Id;
  kind: ProgressReportKind;
  note: string;
  reportedAt: string;
}

// One record as it was before and after a direct edit: before is missing for a created record, after for a
// removed one.
export type EditedRecord =
  { target: "task"; before?: Task; after?: Task } | { target: "time-block"; before?: TimeBlock; after?: TimeBlock };

// A direct edit the user can undo (PRD Section 6 "Plan changes"). Only the latest applied edit can be undone.
// A proposed edit is a list of changes made in chat that waits for the user to confirm it (#17); its `before`
// records carry the versions the list was made from.
export interface PlanEdit extends OwnedRecord {
  changes: EditedRecord[];
  madeAt: string;
  status: "applied" | "undone" | "proposed";
}
