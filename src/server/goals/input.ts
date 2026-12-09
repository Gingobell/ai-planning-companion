import { z } from "zod";
import type { TaskStatus } from "@/domain/records";
import type { ShownRecord, ShownReport } from "@/server/goals/apply";
import { recordId } from "@/server/input-schemas";
import { MAX_TEXT_LENGTH, type Parsed } from "@/server/preferences/input";

// Server actions are public endpoints, so every argument is checked here before it reaches the rules or the
// database, as on the preferences page.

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

const shown = z.object({ id: recordId, version: z.number().int().min(0) });
const shownReport = shown.extend({ reportId: recordId });

export function parseShown(value: unknown): Parsed<ShownRecord> {
  const result = shown.safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}

export function parseShownReport(value: unknown): Parsed<ShownReport> {
  const result = shownReport.safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}

// The rules trim it and refuse an empty one, and say why.
export function parseCategory(value: unknown): Parsed<string> {
  const result = z.string().max(MAX_TEXT_LENGTH).safeParse(value);
  return result.success ? { kind: "ok", value: result.data } : { kind: "invalid", error: INVALID };
}
