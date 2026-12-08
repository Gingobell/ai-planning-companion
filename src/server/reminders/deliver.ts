import { Temporal } from "temporal-polyfill";
import type { Id, Reminder, Task } from "@/domain/records";
import { dueReminders } from "@/domain/reminders/due-reminders";
import { replanReminders, type ApplyContext } from "@/server/preferences/apply";

// Delivers the reminders and check-ins that are due (#23). The open app calls this once a minute, since
// Vercel Hobby cannot run a job every minute (docs/plans/run-reminders.md).

export interface DeliveredReminder {
  id: Id;
  kind: "task" | "check-in";
  title: string;
  scheduledFor: string;
  notify: boolean;
}

export type DeliveryResult =
  | {
      status: "delivered";
      // Newly delivered now: the page notifies these.
      delivered: DeliveredReminder[];
      // Delivered in the last 12 hours, so the page lists them again after a reload.
      recent: DeliveredReminder[];
      upcoming: boolean;
    }
  | { status: "error"; error: string };

// Delivered reminders stay listed this long, so a reload or a closed window does not lose them.
const LISTED_FOR = Temporal.Duration.from({ hours: 12 });

const NOT_LOADED = "Reminders could not be checked. They will be checked again in a minute.";

const titleOf = (reminder: Reminder, tasks: Task[]) =>
  reminder.kind === "check-in"
    ? "Daily check-in"
    : (tasks.find((task) => task.id === reminder.taskId)?.title ?? "Planned work");

// Replans first, so a pause or a task closed since the last plan is respected, then marks each due reminder
// delivered at the version it was read. A save that conflicts means another tab delivered it first, so it is
// left out and never shown twice.
export async function deliverDueReminders(context: ApplyContext): Promise<DeliveryResult> {
  const { repos, now } = context;
  const user = await repos.user.get();
  if (user === undefined) return { status: "error", error: NOT_LOADED };
  const replanned = await replanReminders(context, user);
  if (replanned.status === "error") return { status: "error", error: NOT_LOADED };
  const [reminders, tasks] = await Promise.all([repos.reminders.list(), repos.tasks.list()]);
  const toEntry = (reminder: Reminder, notify: boolean): DeliveredReminder => ({
    id: reminder.id,
    kind: reminder.kind,
    title: titleOf(reminder, tasks),
    scheduledFor: reminder.scheduledFor,
    notify,
  });
  const delivered: DeliveredReminder[] = [];
  for (const { reminder, notify } of dueReminders({ now, user, reminders })) {
    const result = await repos.reminders.save({ ...reminder, status: "delivered" });
    if (result.kind !== "saved") continue;
    delivered.push(toEntry(reminder, notify));
  }
  // Whether any reminder is still to come, so the page asks for notification permission only when it matters.
  const upcoming = reminders.some((reminder) => reminder.status === "pending" && reminder.scheduledFor > now);
  // Compared as instants: the database may return "…:00.000Z" where the rules wrote "…:00Z".
  const since = Temporal.Instant.from(now).subtract(LISTED_FOR);
  const isRecent = (reminder: Reminder) =>
    Temporal.Instant.compare(Temporal.Instant.from(reminder.scheduledFor), since) >= 0;
  const earlier = reminders
    .filter((reminder) => reminder.status === "delivered" && isRecent(reminder))
    .map((reminder) => toEntry(reminder, false));
  const recent = [...earlier, ...delivered.map((entry) => ({ ...entry, notify: false }))].sort((a, b) =>
    Temporal.Instant.compare(Temporal.Instant.from(a.scheduledFor), Temporal.Instant.from(b.scheduledFor)),
  );
  return { status: "delivered", delivered, recent, upcoming };
}
