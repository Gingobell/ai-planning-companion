import type { Id } from "@/domain/records";
import type { ApplyContext } from "@/server/preferences/apply";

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
  { status: "delivered"; delivered: DeliveredReminder[] } | { status: "error"; error: string };

export async function deliverDueReminders(context: ApplyContext): Promise<DeliveryResult> {
  void context;
  throw new Error("not implemented");
}
