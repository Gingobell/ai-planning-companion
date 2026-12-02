"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import {
  addCheckInTime,
  pauseReminders,
  removeCheckInTime,
  resumeReminders,
  setQuietHours,
} from "@/domain/reminders/reminder-settings";
import {
  changePreference,
  changeSettings,
  correctStoredPreference,
  setTaskReminders,
  type ApplyContext,
  type ApplyResult,
} from "@/server/preferences/apply";
import { parseLocalTime, parseRecordId, parseTaskSwitch, parseWording } from "@/server/preferences/input";
import { getCurrentUser } from "@/server/session";

// Server actions for the preferences page. Each reads the signed-in user through getCurrentUser(), never a
// user id from the request, and does its work in apply.ts.

export type ActionState = ApplyResult | null;

async function withContext(work: (context: ApplyContext) => Promise<ApplyResult>): Promise<ApplyResult> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const result = await work({ repos: current.repos, userId: current.id, now: Temporal.Now.instant().toString() });
  refresh();
  return result;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const rejected = (error: string): ApplyResult => ({ status: "error", error });

async function changePreferenceAction(id: unknown, change: "confirm" | "decline" | "remove"): Promise<ApplyResult> {
  const parsed = parseRecordId(id);
  if (parsed.kind === "invalid") return rejected(parsed.error);
  return withContext((context) => changePreference(context, parsed.value, change));
}

export async function confirmPreferenceAction(id: string): Promise<ApplyResult> {
  return changePreferenceAction(id, "confirm");
}

export async function declinePreferenceAction(id: string): Promise<ApplyResult> {
  return changePreferenceAction(id, "decline");
}

export async function removePreferenceAction(id: string): Promise<ApplyResult> {
  return changePreferenceAction(id, "remove");
}

export async function correctPreferenceAction(id: string, _state: ActionState, form: FormData): Promise<ApplyResult> {
  const parsedId = parseRecordId(id);
  if (parsedId.kind === "invalid") return rejected(parsedId.error);
  const wording = parseWording(form);
  if (wording.kind === "invalid") return rejected(wording.error);
  return withContext((context) => correctStoredPreference(context, parsedId.value, wording.value));
}

export async function addCheckInAction(_state: ActionState, form: FormData): Promise<ApplyResult> {
  const time = field(form, "time");
  return withContext((context) => changeSettings(context, (user) => addCheckInTime(user, time)));
}

export async function removeCheckInAction(time: string): Promise<ApplyResult> {
  const parsed = parseLocalTime(time);
  if (parsed.kind === "invalid") return rejected(parsed.error);
  return withContext((context) => changeSettings(context, (user) => removeCheckInTime(user, parsed.value)));
}

export async function setQuietHoursAction(_state: ActionState, form: FormData): Promise<ApplyResult> {
  const window = { start: field(form, "start"), end: field(form, "end") };
  return withContext((context) => changeSettings(context, (user) => setQuietHours(user, window)));
}

export async function clearQuietHoursAction(): Promise<ApplyResult> {
  return withContext((context) => changeSettings(context, (user) => setQuietHours(user, undefined)));
}

// An empty date pauses until the user resumes.
export async function pauseAction(_state: ActionState, form: FormData): Promise<ApplyResult> {
  const until = field(form, "until");
  return withContext((context) =>
    changeSettings(context, (user) => pauseReminders(user, until === "" ? undefined : until, context.now)),
  );
}

export async function resumeAction(): Promise<ApplyResult> {
  return withContext((context) => changeSettings(context, resumeReminders));
}

export async function setTaskRemindersAction(taskId: string, enabled: boolean): Promise<ApplyResult> {
  const parsed = parseTaskSwitch(taskId, enabled);
  if (parsed.kind === "invalid") return rejected(parsed.error);
  return withContext((context) => setTaskReminders(context, parsed.value.taskId, parsed.value.enabled));
}
