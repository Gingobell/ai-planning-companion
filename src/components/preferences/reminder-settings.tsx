"use client";

import {
  addCheckInAction,
  clearQuietHoursAction,
  pauseAction,
  removeCheckInAction,
  resumeAction,
  setQuietHoursAction,
  setTaskRemindersAction,
} from "@/server/preferences/actions";
import { ActionButton, ActionForm, Field, inputStyle } from "@/components/preferences/controls";

export interface ReminderSettingsView {
  checkInTimes: string[];
  quietHours?: { start: string; end: string };
  // "until-resumed", a local date such as "Sat, Dec 5", or undefined when not paused.
  pausedUntil?: string;
}

const row = "flex flex-col gap-s3 border-t border-line py-s3 wide:flex-row wide:items-center wide:gap-s4";
const rowTitle = "text-base font-medium text-ink wide:shrink-0";

export function ReminderSettings({ settings }: { settings: ReminderSettingsView }) {
  return (
    <div className="flex flex-col">
      <div className={row}>
        <p className={rowTitle}>Daily check-ins</p>
        <div className="flex min-w-0 flex-1 flex-col gap-s3">
          {settings.checkInTimes.length === 0 ? (
            <p className="text-sm text-muted">No check-ins yet.</p>
          ) : (
            <ul className="flex flex-wrap items-center gap-s2">
              {settings.checkInTimes.map((time) => (
                <li key={time} className="flex items-center gap-s2">
                  <span className="text-base tabular-nums text-ink">{time}</span>
                  <ActionButton action={() => removeCheckInAction(time)} label={`Remove check-in at ${time}`}>
                    Remove
                  </ActionButton>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addCheckInAction} submitLabel="Add" ariaLabel="Add a check-in time">
            <Field label="New check-in">
              <input name="time" type="time" required className={inputStyle} />
            </Field>
          </ActionForm>
        </div>
      </div>

      <div className={row}>
        <p className={rowTitle}>Quiet hours</p>
        <div className="flex min-w-0 flex-1 flex-col gap-s3">
          <p className="text-sm text-muted">
            {settings.quietHours ? (
              <span className="tabular-nums">
                No reminders from {settings.quietHours.start} to {settings.quietHours.end}.
              </span>
            ) : (
              "Off. Reminders can arrive at any time."
            )}
          </p>
          <div className="flex flex-wrap items-end gap-s2">
            <ActionForm action={setQuietHoursAction} submitLabel="Set" ariaLabel="Set quiet hours">
              <Field label="From">
                <input
                  name="start"
                  type="time"
                  required
                  defaultValue={settings.quietHours?.start}
                  className={inputStyle}
                />
              </Field>
              <Field label="To">
                <input name="end" type="time" required defaultValue={settings.quietHours?.end} className={inputStyle} />
              </Field>
            </ActionForm>
            {settings.quietHours && <ActionButton action={clearQuietHoursAction}>Turn off</ActionButton>}
          </div>
        </div>
      </div>

      <div className={row}>
        <p className={rowTitle}>Pause</p>
        <div className="flex min-w-0 flex-1 flex-col gap-s3">
          {settings.pausedUntil ? (
            <div className="flex flex-wrap items-center gap-s3">
              <p className="text-sm text-ink-2">
                Paused {settings.pausedUntil === "until-resumed" ? "until you resume" : `until ${settings.pausedUntil}`}
                .
              </p>
              <ActionButton variant="primary" action={resumeAction}>
                Resume
              </ActionButton>
            </div>
          ) : (
            <ActionForm action={pauseAction} submitLabel="Pause" ariaLabel="Pause reminders">
              <Field label="Until (leave empty to pause until you resume)">
                <input name="until" type="date" className={inputStyle} />
              </Field>
            </ActionForm>
          )}
        </div>
      </div>
    </div>
  );
}

export interface TaskReminderRow {
  id: string;
  title: string;
  enabled: boolean;
}

// Users choose which tasks get reminders; there is no follow-up after every task by default (PRD US-04).
export function TaskReminders({ tasks }: { tasks: TaskReminderRow[] }) {
  if (tasks.length === 0) return <p className="text-sm text-muted">No open tasks.</p>;
  return (
    <ul className="flex flex-col">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-s4 border-t border-line py-s3">
          <p className="min-w-0 flex-1 text-base break-words text-ink">{task.title}</p>
          {/* The state is a word as well as the fill, and the switch's name contains its visible text (WCAG 2.5.3). */}
          <span className="text-sm text-muted" aria-hidden>
            {task.enabled ? "On" : "Off"}
          </span>
          <ActionButton
            variant={task.enabled ? "primary" : "neutral"}
            action={() => setTaskRemindersAction(task.id, !task.enabled)}
            label={`Reminders for ${task.title}`}
            pressed={task.enabled}
          >
            Reminders
          </ActionButton>
        </li>
      ))}
    </ul>
  );
}
