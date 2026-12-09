"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DeliveredReminder } from "@/server/reminders/deliver";
import { deliverDueRemindersAction } from "@/server/reminders/actions";

// Delivers reminders while the app is open (#23): asks the server once a minute, shows a browser notification
// for each reminder that is on time, and lists the ones delivered in the last 12 hours until dismissed, so nothing
// depends on notifications alone (PRD Section 7).

const POLL_MS = 60_000;
// Just over the server's 30-second limit between checks (src/server/reminders/throttle.ts).
const SKIPPED_RETRY_MS = 31_000;

type Permission = NotificationPermission | "unsupported";

const button =
  "inline-flex h-control-sm items-center justify-center self-center rounded-md px-pad-sm text-control leading-none font-semibold shadow-raised active:translate-y-px active:shadow-inset";

const timeOf = (instant: string) => new Date(instant).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function currentPermission(): Permission {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

function notify(reminder: DeliveredReminder) {
  // The tag lets the system replace a notification for the same reminder instead of stacking a second one.
  new Notification(reminder.title, { body: `Planned for ${timeOf(reminder.scheduledFor)}`, tag: reminder.id });
}

// Dismissed reminders are remembered in this browser, so they stay gone after a reload.
const DISMISSED_KEY = "dismissed-reminders";

function readDismissed(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

// Keeps only the latest ids; the server lists reminders from the last 12 hours, far fewer than this.
function saveDismissed(id: string) {
  const ids = [...readDismissed().filter((existing) => existing !== id), id].slice(-200);
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids));
  } catch {
    // Storage can be full or blocked; the reminder is still hidden until the next reload.
  }
}

export function ReminderPoller() {
  const [due, setDue] = useState<DeliveredReminder[]>([]);
  const [upcoming, setUpcoming] = useState(false);
  const [permission, setPermission] = useState<Permission>("default");

  useEffect(() => {
    let retry: number | undefined;
    async function check(first = false) {
      const result = await deliverDueRemindersAction();
      // A reload or a new tab within 30 seconds of another check is skipped; check again soon so the list
      // does not wait a full minute to appear.
      if (result.status === "skipped" && first) retry = window.setTimeout(() => void check(), SKIPPED_RETRY_MS);
      if (result.status !== "delivered") return;
      setUpcoming(result.upcoming);
      const allowed = currentPermission() === "granted";
      for (const reminder of result.delivered) if (reminder.notify && allowed) notify(reminder);
      const dismissed = readDismissed();
      setDue(result.recent.filter((reminder) => !dismissed.includes(reminder.id)));
    }
    // The first check runs after mount; the server has no Notification API, so the first render cannot know it.
    const first = window.setTimeout(() => {
      setPermission(currentPermission());
      void check(true);
    }, 0);
    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.clearTimeout(retry);
    };
  }, []);

  async function turnOn() {
    setPermission(await Notification.requestPermission());
  }

  const askToTurnOn = upcoming && permission === "default";
  const cannotNotify = (upcoming || due.length > 0) && (permission === "denied" || permission === "unsupported");
  if (due.length === 0 && !askToTurnOn && !cannotNotify) return null;

  return (
    // Same width and side padding as the page view below, so the box lines up with the page heading.
    <div className="mx-auto w-full max-w-page px-s4 pt-s4 wide:px-s8">
      <section aria-label="Reminders" className="flex flex-col gap-s3 rounded-md border border-line px-s4 py-s3">
        {askToTurnOn && (
          <div className="flex flex-wrap items-center gap-s3">
            <p className="text-sm text-ink-2">Turn on notifications to get reminders while you work in other tabs.</p>
            <button type="button" onClick={() => void turnOn()} className={`${button} bg-accent text-on-accent`}>
              Turn on
            </button>
          </div>
        )}
        {cannotNotify && (
          <p className="text-sm text-ink-2" role="status">
            {permission === "denied"
              ? "Notifications are blocked for this site, so reminders appear only here while the app is open."
              : "This browser cannot show notifications, so reminders appear only here while the app is open."}
          </p>
        )}
        {due.length > 0 && (
          <ul className="flex flex-col" aria-live="polite">
            {due.map((reminder) => (
              <li
                key={reminder.id}
                className="flex flex-wrap items-center gap-s3 border-t border-line py-s2 first:border-t-0"
              >
                <span className="text-base text-ink">
                  {reminder.title} <span className="text-sm text-muted">· {timeOf(reminder.scheduledFor)}</span>
                </span>
                {reminder.kind === "check-in" && (
                  <Link href="/" className={`${button} bg-surface text-ink-2`}>
                    Open chat
                  </Link>
                )}
                <button
                  type="button"
                  aria-label={`Dismiss ${reminder.title}`}
                  onClick={() => {
                    saveDismissed(reminder.id);
                    setDue((shown) => shown.filter((s) => s.id !== reminder.id));
                  }}
                  className={`${button} bg-surface text-ink-2`}
                >
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
