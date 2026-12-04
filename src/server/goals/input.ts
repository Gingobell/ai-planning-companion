import { z } from "zod";
import type { TaskStatus } from "@/domain/records";
import { MAX_TEXT_LENGTH, parseRecordId, type Parsed } from "@/server/preferences/input";

// Server actions are public endpoints, so every argument is checked here before it reaches the rules or the
// database, as on the preferences page.

export { parseRecordId };

const INVALID = "Something went wrong. Please reload the page and try again.";

export type StepReport = "partial" | "blocker" | "completed";

const statuses = ["not-started", "in-progress", "blocked", "completed", "canceled"] as const satisfies TaskStatus[];

export function parseStepReport(value: unknown): Parsed<StepReport> {
  const result = z.enum(["partial", "blocker", "completed"]).safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}

export function parseTaskStatus(value: unknown): Parsed<TaskStatus> {
  const result = z.enum(statuses).safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}

export function parseStepTitle(form: FormData): Parsed<string> {
  const raw = form.get("title");
  const title = typeof raw === "string" ? raw.trim() : "";
  if (title === "") return { kind: "invalid", error: "Give the step a name." };
  if (title.length > MAX_TEXT_LENGTH) return { kind: "invalid", error: `Use up to ${MAX_TEXT_LENGTH} characters.` };
  return { kind: "ok", value: title };
}
