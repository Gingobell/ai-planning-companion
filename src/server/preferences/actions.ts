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
import { getCurrentUser } from "@/server/session";

// Server actions for the preferences page. Each reads the signed-in user through getCurrentUser(), never a
// user id from the request, and does its work in apply.ts.

export type ActionState = ApplyResult | null;

const MAX_TEXT_LENGTH = 200;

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

export async function confirmPreferenceAction(id: string): Promise<ApplyResult> {
  return withContext((context) => changePreference(context, id, "confirm"));
}

export async function declinePreferenceAction(id: string): Promise<ApplyResult> {
  return withContext((context) => changePreference(context, id, "decline"));
}

export async function removePreferenceAction(id: string): Promise<ApplyResult> {
  return withContext((context) => changePreference(context, id, "remove"));
}

export async function correctPreferenceAction(id: string, _state: ActionState, form: FormData): Promise<ApplyResult> {
  const description = field(form, "description");
  const scope = field(form, "scope");
  const start = field(form, "start");
  const end = field(form, "end");
  if (description === "" || scope === "")
    return { status: "error", error: "Describe the preference and what it is for." };
  if (description.length > MAX_TEXT_LENGTH || scope.length > MAX_TEXT_LENGTH) {
    return { status: "error", error: `Keep each field under ${MAX_TEXT_LENGTH} characters.` };
  }
  if ((start === "") !== (end === ""))
    return { status: "error", error: "Give both a start and an end time, or neither." };
  const wording = { description, scope, ...(start === "" ? {} : { preferredWindow: { start, end } }) };
  return withContext((context) => correctStoredPreference(context, id, wording, crypto.randomUUID()));
}

export async function addCheckInAction(_state: ActionState, form: FormData): Promise<ApplyResult> {
  const time = field(form, "time");
  return withContext((context) => changeSettings(context, (user) => addCheckInTime(user, time)));
}

export async function removeCheckInAction(time: string): Promise<ApplyResult> {
  return withContext((context) => changeSettings(context, (user) => removeCheckInTime(user, time)));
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
  return withContext((context) => setTaskReminders(context, taskId, enabled));
}
