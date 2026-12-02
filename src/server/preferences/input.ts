import { z } from "zod";
import { isLocalTime } from "@/domain/reminders/reminder-settings";
import type { PreferenceWording } from "@/server/preferences/apply";

// Server actions are public endpoints: anyone signed in can call them with any arguments, not only through
// the page. Every argument is checked here before it reaches the rules or the database (security review of #76).

export type Parsed<T> = { kind: "ok"; value: T } | { kind: "invalid"; error: string };

export const MAX_TEXT_LENGTH = 200;

const INVALID = "Something went wrong. Please reload the page and try again.";

const recordId = z.string().min(1).max(MAX_TEXT_LENGTH);
const localTime = z.string().refine(isLocalTime);

function parse<T>(schema: z.ZodType<T>, value: unknown): Parsed<T> {
  const result = schema.safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}

export const parseRecordId = (value: unknown): Parsed<string> => parse(recordId, value);

export const parseLocalTime = (value: unknown): Parsed<string> => parse(localTime, value);

export const parseTaskSwitch = (taskId: unknown, enabled: unknown): Parsed<{ taskId: string; enabled: boolean }> =>
  parse(z.object({ taskId: recordId, enabled: z.boolean() }), { taskId, enabled });

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

// The corrected wording from the form: required text within limits, and an optional time window whose start
// and end are both valid "HH:MM" times and differ.
export function parseWording(form: FormData): Parsed<PreferenceWording> {
  const description = text(form, "description");
  const scope = text(form, "scope");
  const start = text(form, "start");
  const end = text(form, "end");
  if (description === "" || scope === "") {
    return { kind: "invalid", error: "Describe the preference and what it is for." };
  }
  if (description.length > MAX_TEXT_LENGTH || scope.length > MAX_TEXT_LENGTH) {
    return { kind: "invalid", error: `Keep each field under ${MAX_TEXT_LENGTH} characters.` };
  }
  if (start === "" && end === "") return { kind: "ok", value: { description, scope } };
  if (!isLocalTime(start) || !isLocalTime(end)) {
    return { kind: "invalid", error: 'Give both times like "19:00", or leave both empty.' };
  }
  if (start === end) return { kind: "invalid", error: "The start and end times must differ." };
  return { kind: "ok", value: { description, scope, preferredWindow: { start, end } } };
}
