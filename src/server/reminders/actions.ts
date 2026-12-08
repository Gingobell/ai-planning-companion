"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import { getLanguageModel } from "@/llm/gemini";
import { postDeliveredCheckIns } from "@/server/chat/check-in";
import { deliverDueReminders, type DeliveryResult } from "@/server/reminders/deliver";
import { getCurrentUser } from "@/server/session";

// A missing GEMINI_API_KEY only means the check-in is worded by its template.
function languageModel() {
  try {
    return getLanguageModel();
  } catch {
    return undefined;
  }
}

// Called by the open app once a minute. It takes no arguments: the user comes from the session only.
// A delivered check-in is also posted to today's chat (#23 R7), and the page refreshes to show it.
export async function deliverDueRemindersAction(): Promise<DeliveryResult> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const context = { repos: current.repos, userId: current.id, now: Temporal.Now.instant().toString() };
  const result = await deliverDueReminders(context);
  if (result.status === "delivered" && (await postDeliveredCheckIns(context, result.delivered, languageModel))) {
    refresh();
  }
  return result;
}
