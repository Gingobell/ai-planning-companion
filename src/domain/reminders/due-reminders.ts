import type { Reminder, User } from "@/domain/records";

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

export function dueReminders(input: DueRemindersInput): DueReminder[] {
  void input;
  throw new Error("not implemented");
}
