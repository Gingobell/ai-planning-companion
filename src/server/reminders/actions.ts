"use server";

import { Temporal } from "temporal-polyfill";
import { deliverDueReminders, type DeliveryResult } from "@/server/reminders/deliver";
import { getCurrentUser } from "@/server/session";

// Called by the open app once a minute. It takes no arguments: the user comes from the session only.
export async function deliverDueRemindersAction(): Promise<DeliveryResult> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  return deliverDueReminders({ repos: current.repos, userId: current.id, now: Temporal.Now.instant().toString() });
}
