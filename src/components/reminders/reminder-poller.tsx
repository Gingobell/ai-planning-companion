"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DeliveredReminder } from "@/server/reminders/deliver";
import { deliverDueRemindersAction } from "@/server/reminders/actions";

// Delivers reminders while the app is open (#23): asks the server once a minute, shows a browser notification
// for each reminder that is on time, and keeps every delivered one listed here until dismissed, so nothing
// depends on notifications alone (PRD Section 7).

const POLL_MS = 60_000;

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

export function ReminderPoller() {
  const [due, setDue] = useState<DeliveredReminder[]>([]);
  const [upcoming, setUpcoming] = useState(false);
  const [permission, setPermission] = useState<Permission>("default");

  useEffect(() => {
    async function check() {
      const result = await deliverDueRemindersAction();
      if (result.status === "error") return;
      setUpcoming(result.upcoming);
      if (result.delivered.length === 0) return;
      const allowed = currentPermission() === "granted";
      for (const reminder of result.delivered) if (reminder.notify && allowed) notify(reminder);
      setDue((shown) => [...shown, ...result.delivered.filter((reminder) => !shown.some((s) => s.id === reminder.id))]);
    }
    // The first check runs after mount; the server has no Notification API, so the first render cannot know it.
    const first = window.setTimeout(() => {
      setPermission(currentPermission());
      void check();
    }, 0);
    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  async function turnOn() {
    setPermission(await Notification.requestPermission());
  }

  const askToTurnOn = upcoming && permission === "default";
  const cannotNotify = (upcoming || due.length > 0) && (permission === "denied" || permission === "unsupported");
  if (due.length === 0 && !askToTurnOn && !cannotNotify) return null;

  return (
    <section
      aria-label="Reminders"
      className="mx-s4 mt-s4 flex flex-col gap-s3 rounded-md border border-line px-s4 py-s3 wide:mx-s8"
    >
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
                onClick={() => setDue((shown) => shown.filter((s) => s.id !== reminder.id))}
                className={`${button} bg-surface text-ink-2`}
              >
                Dismiss
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
