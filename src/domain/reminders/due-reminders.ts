import { Temporal } from "temporal-polyfill";
import type { Reminder, User } from "@/domain/records";
import { isInQuietHours, isPaused } from "@/domain/reminders/plan-reminders";

// Which pending reminders are due at `now`, and which of them should also raise a notification (#23).

export interface DueReminder {
  reminder: Reminder;
  notify: boolean;
}

export interface DueRemindersInput {
  now: string;
  user: User;
  reminders: Reminder[];
}

// A reminder found later than this (the app was closed) is still listed, but without a notification.
const NOTIFY_WITHIN = Temporal.Duration.from({ minutes: 15 });

const instant = (value: string) => Temporal.Instant.from(value);

// While reminders are paused nothing is delivered; held reminders stay pending and appear after the pause.
export function dueReminders({ now, user, reminders }: DueRemindersInput): DueReminder[] {
  const at = instant(now);
  if (isPaused(at, user)) return [];
  const quiet = isInQuietHours(at, user);
  const earliestNotified = at.subtract(NOTIFY_WITHIN);
  return reminders
    .filter(
      (reminder) => reminder.status === "pending" && Temporal.Instant.compare(instant(reminder.scheduledFor), at) <= 0,
    )
    .sort((a, b) => Temporal.Instant.compare(instant(a.scheduledFor), instant(b.scheduledFor)))
    .map((reminder) => ({
      reminder,
      notify: !quiet && Temporal.Instant.compare(instant(reminder.scheduledFor), earliestNotified) >= 0,
    }));
}
