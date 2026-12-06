import type { Id, LocalWindow, Preference, User } from "@/domain/records";
import type { SaveResult } from "@/domain/repositories";
import type { ScopedRepositories } from "@/data/scoped-repositories";
import {
  confirmPreference,
  correctPreference,
  declinePreference,
  removePreference,
  type PreferenceResult,
} from "@/domain/preferences/preference-state";
import { planReminders } from "@/domain/reminders/plan-reminders";
import type { SettingsResult } from "@/domain/reminders/reminder-settings";

// The work behind each action on the preferences page, kept apart from Next.js so it runs in tests on the
// in-memory store. Every read and write goes through the signed-in user's scoped repositories.

export interface ApplyContext {
  repos: ScopedRepositories;
  userId: Id;
  now: string;
}

export type ApplyResult = { status: "saved" } | { status: "error"; error: string };

const saved: ApplyResult = { status: "saved" };
const error = (message: string): ApplyResult => ({ status: "error", error: message });
const NOT_SAVED = "Not saved, please try again.";

// How far ahead reminders and check-ins are planned when settings change.
export const REMINDER_HORIZON_DAYS = 7;

const isSaved = (result: SaveResult<unknown>) => result.kind === "saved";

// Reminder ids are unique across users in the database, so they carry the user id as well as the key.
const reminderId = (userId: Id, deliveryKey: string) => `${userId}:${deliveryKey}`;

// Saves what the reminder rules (#31) say should exist now: new reminders are created and pending ones
// that no longer fit are canceled. A reminder that already exists from an earlier save is kept.
export async function replanReminders(context: ApplyContext, user: User): Promise<ApplyResult> {
  const { repos, userId, now } = context;
  const [tasks, timeBlocks, existing] = await Promise.all([
    repos.tasks.list(),
    repos.timeBlocks.list(),
    repos.reminders.list(),
  ]);
  const plan = planReminders({ now, horizonDays: REMINDER_HORIZON_DAYS, user, tasks, timeBlocks, existing });
  for (const draft of plan.create) {
    const id = reminderId(userId, draft.deliveryKey);
    // A canceled reminder keeps its id, so a reminder wanted again (a block moved back, reminders switched
    // back on) is brought back on top of it instead of created, which would fail on the taken id.
    const canceled = existing.find((reminder) => reminder.id === id && reminder.status === "canceled");
    const result = await repos.reminders.save(
      canceled === undefined
        ? { ...draft, id, version: 0, status: "pending" }
        : { ...canceled, ...draft, status: "pending" },
    );
    if (result.kind === "not-found") return error(NOT_SAVED);
  }
  for (const id of plan.cancel) {
    const reminder = existing.find((candidate) => candidate.id === id);
    if (reminder === undefined) continue;
    if (!isSaved(await repos.reminders.save({ ...reminder, status: "canceled" }))) return error(NOT_SAVED);
  }
  return saved;
}

const PREFERENCE_REJECTED = "This preference was already corrected or removed, so it was not changed.";

async function savePreferenceResult(repos: ScopedRepositories, result: PreferenceResult): Promise<ApplyResult> {
  if (result.kind === "rejected") return error(PREFERENCE_REJECTED);
  if (result.kind === "unchanged") return saved;
  return isSaved(await repos.preferences.save(result.preference)) ? saved : error(NOT_SAVED);
}

const preferenceRules = { confirm: confirmPreference, decline: declinePreference, remove: removePreference };

// Confirm or decline a suggestion, or remove a preference, through the preference rules (#36).
export async function changePreference(
  context: ApplyContext,
  id: Id,
  change: keyof typeof preferenceRules,
): Promise<ApplyResult> {
  const preference = await context.repos.preferences.get(id);
  if (preference === undefined) return error(PREFERENCE_REJECTED);
  return savePreferenceResult(context.repos, preferenceRules[change](preference));
}

export interface PreferenceWording {
  description: string;
  scope: string;
  preferredWindow?: LocalWindow;
}

// One replacement id per version of the old preference, so two corrections sent at once cannot both save:
// the second finds the id taken and stops (security review of #76).
export const replacementIdFor = (preference: Preference): Id => `${preference.id}:correction:${preference.version}`;

// Replaces a preference with the user's corrected wording. The old one keeps a link to its replacement,
// so it is never restored (PRD Section 6). The repositories save one record at a time, so the change is
// made all or nothing by hand: the replacement is saved first and removed again if marking the old one fails.
export async function correctStoredPreference(
  context: ApplyContext,
  id: Id,
  wording: PreferenceWording,
): Promise<ApplyResult> {
  const { repos, userId } = context;
  const preference = await repos.preferences.get(id);
  if (preference === undefined) return error(PREFERENCE_REJECTED);
  const result = correctPreference(preference, { ...wording, id: replacementIdFor(preference), userId });
  if (result.kind === "rejected") return error(PREFERENCE_REJECTED);
  if (!isSaved(await repos.preferences.save(result.replacement))) return error(NOT_SAVED);
  if (isSaved(await repos.preferences.save(result.old))) return saved;
  await repos.preferences.remove(result.replacement.id);
  return error(NOT_SAVED);
}

const SETTINGS_ERRORS: Record<Extract<SettingsResult, { kind: "invalid" }>["reason"], string> = {
  "bad-time": 'Use a time like "09:00" or "21:30".',
  "empty-window": "Quiet hours need different start and end times.",
  "bad-date": "Pick a valid date.",
  "not-in-future": "Pick a date after today.",
};

// Applies one change to check-ins, quiet hours or pausing to the latest saved settings, then replans.
export async function changeSettings(
  context: ApplyContext,
  change: (user: User) => SettingsResult,
): Promise<ApplyResult> {
  const user = await context.repos.user.get();
  if (user === undefined) return error(NOT_SAVED);
  const result = change(user);
  if (result.kind === "invalid") return error(SETTINGS_ERRORS[result.reason]);
  if (result.kind === "unchanged") return saved;
  const save = await context.repos.user.save(result.user);
  if (save.kind !== "saved") return error(NOT_SAVED);
  return replanReminders(context, save.record);
}

// Turns reminders for one open task on or off (PRD US-04), then replans.
export async function setTaskReminders(context: ApplyContext, taskId: Id, enabled: boolean): Promise<ApplyResult> {
  const { repos } = context;
  const [task, user] = await Promise.all([repos.tasks.get(taskId), repos.user.get()]);
  if (task === undefined || user === undefined) return error(NOT_SAVED);
  if (task.remindersEnabled !== enabled) {
    if (!isSaved(await repos.tasks.save({ ...task, remindersEnabled: enabled }))) return error(NOT_SAVED);
  }
  return replanReminders(context, user);
}

// What the page shows: confirmed preferences and the assistant's suggestions; corrected and removed ones
// are history and stay hidden.
export function visiblePreferences(preferences: Preference[]): { confirmed: Preference[]; suggested: Preference[] } {
  return {
    confirmed: preferences.filter((preference) => preference.status === "confirmed"),
    suggested: preferences.filter((preference) => preference.status === "tentative"),
  };
}
