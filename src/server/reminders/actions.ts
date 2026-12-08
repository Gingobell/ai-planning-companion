"use server";

import { Temporal } from "temporal-polyfill";
import { deliverDueReminders, type DeliveryResult } from "@/server/reminders/deliver";
import { createCheckThrottle } from "@/server/reminders/throttle";
import { getCurrentUser } from "@/server/session";

const throttle = createCheckThrottle(30);

// Called by the open app once a minute. It takes no arguments: the user comes from the session only.
// A check within 30 seconds of the last one is skipped, and the page keeps what it shows.
export async function deliverDueRemindersAction(): Promise<DeliveryResult | { status: "skipped" }> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const now = Temporal.Now.instant().toString();
  if (!throttle.allow(current.id, now)) return { status: "skipped" };
  return deliverDueReminders({ repos: current.repos, userId: current.id, now });
}
