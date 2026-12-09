"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import { getLanguageModel } from "@/llm/gemini";
import { postDeliveredCheckIns } from "@/server/chat/check-in";
import { deliverDueReminders, type DeliveryResult } from "@/server/reminders/deliver";
import { createCheckThrottle } from "@/server/reminders/throttle";
import { getCurrentUser } from "@/server/session";

// A missing GEMINI_API_KEY only means the check-in is worded by its template.
function languageModel() {
  try {
    return getLanguageModel();
  } catch {
    return undefined;
  }
}

const throttle = createCheckThrottle(30);

// Called by the open app once a minute. It takes no arguments: the user comes from the session only.
// A check within 30 seconds of the last one is skipped, and the page keeps what it shows. A delivered check-in
// is also posted to today's chat (#23 R7), and the page refreshes to show it.
export async function deliverDueRemindersAction(): Promise<DeliveryResult | { status: "skipped" }> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const now = Temporal.Now.instant().toString();
  if (!throttle.allow(current.id, now)) return { status: "skipped" };
  const context = { repos: current.repos, userId: current.id, now };
  const result = await deliverDueReminders(context);
  if (result.status === "delivered" && (await postDeliveredCheckIns(context, result.delivered, languageModel))) {
    refresh();
  }
  return result;
}
