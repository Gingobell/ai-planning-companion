import { Suspense } from "react";
import { Temporal } from "temporal-polyfill";
import type { Preference, User } from "@/domain/records";
import { visiblePreferences } from "@/server/preferences/apply";
import { getCurrentUser } from "@/server/session";
import {
  ConfirmedPreferences,
  SuggestedPreferences,
  type PreferenceRow,
} from "@/components/preferences/preference-rows";
import { ReminderSettings, TaskReminders, type ReminderSettingsView } from "@/components/preferences/reminder-settings";

const toRow = (preference: Preference): PreferenceRow => ({
  id: preference.id,
  description: preference.description,
  scope: preference.scope,
  ...(preference.preferredWindow === undefined ? {} : { window: preference.preferredWindow }),
});

function settingsView(user: User): ReminderSettingsView {
  const pause = user.remindersPause;
  const pausedUntil =
    pause === undefined
      ? undefined
      : pause.until === undefined
        ? "until-resumed"
        : Temporal.Instant.from(pause.until)
            .toZonedDateTimeISO(user.timeZone)
            .toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return {
    checkInTimes: user.checkInTimes,
    ...(user.quietHours === undefined ? {} : { quietHours: user.quietHours }),
    ...(pausedUntil === undefined ? {} : { pausedUntil }),
  };
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-s3">
      <div className="flex flex-col gap-s1">
        <h2 className="text-lg">{title}</h2>
        <p className="text-sm text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

async function PreferencesContent() {
  const current = await getCurrentUser();
  if (current === undefined) return <p className="text-base text-muted">Please sign in again.</p>;
  const [user, preferences, tasks] = await Promise.all([
    current.repos.user.get(),
    current.repos.preferences.list(),
    current.repos.tasks.list(),
  ]);
  if (user === undefined) return <p className="text-base text-muted">Your settings could not be loaded.</p>;
  const { confirmed, suggested } = visiblePreferences(preferences);
  const openTasks = tasks
    .filter((task) => task.status !== "completed" && task.status !== "canceled")
    .map((task) => ({ id: task.id, title: task.title, enabled: task.remindersEnabled }));

  return (
    <>
      <Section
        title="Remembered preferences"
        description="What the assistant uses when it plans. Correct or remove anything that is no longer true."
      >
        <SuggestedPreferences rows={suggested.map(toRow)} />
        <ConfirmedPreferences rows={confirmed.map(toRow)} />
      </Section>
      <Section
        title="Check-ins and reminders"
        description={`Times are in your time zone, ${user.timeZone.replaceAll("_", " ")}.`}
      >
        <ReminderSettings settings={settingsView(user)} />
      </Section>
      <Section
        title="Tasks with reminders"
        description="Only the tasks you turn on get a reminder when their time block starts."
      >
        <TaskReminders tasks={openTasks} />
      </Section>
    </>
  );
}

export default function PreferencesPage() {
  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-s6 px-s4 pt-s6 pb-s8 wide:px-s8">
      <h1 className="text-2xl">Preferences</h1>
      <Suspense fallback={<p className="text-base text-muted">Loading your preferences…</p>}>
        <PreferencesContent />
      </Suspense>
    </div>
  );
}
