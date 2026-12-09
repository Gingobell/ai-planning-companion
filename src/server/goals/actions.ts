"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import type { ApplyContext, ApplyResult } from "@/server/preferences/apply";
import {
  acceptProposedStep,
  changeGoalCategory,
  confirmGoal,
  correctStep,
  rejectProposedStep,
  reportStepProgress,
  type ShownRecord,
  type ShownReport,
} from "@/server/goals/apply";
import { parseCategory, parseShown, parseShownReport, parseStepReport, parseTaskStatus } from "@/server/goals/input";
import type { Parsed } from "@/server/preferences/input";
import { getCurrentUser } from "@/server/session";

// Server actions for the goals page. Each reads the signed-in user through getCurrentUser(), never a user id
// from the request, and does its work in apply.ts.

export type ActionState = ApplyResult | null;

const rejected = (error: string): ApplyResult => ({ status: "error", error });

async function withContext(work: (context: ApplyContext) => Promise<ApplyResult>): Promise<ApplyResult> {
  const current = await getCurrentUser();
  if (current === undefined) return rejected("Please sign in again.");
  const result = await work({ repos: current.repos, userId: current.id, now: Temporal.Now.instant().toString() });
  refresh();
  return result;
}

async function withShown<T>(
  parsed: Parsed<T>,
  work: (context: ApplyContext, shown: T) => Promise<ApplyResult>,
): Promise<ApplyResult> {
  if (parsed.kind === "invalid") return rejected(parsed.error);
  return withContext((context) => work(context, parsed.value));
}

export async function acceptStepAction(shown: ShownRecord): Promise<ApplyResult> {
  return withShown(parseShown(shown), acceptProposedStep);
}

export async function rejectStepAction(shown: ShownRecord): Promise<ApplyResult> {
  return withShown(parseShown(shown), rejectProposedStep);
}

export async function reportStepAction(shown: ShownReport, kind: string): Promise<ApplyResult> {
  const report = parseStepReport(kind);
  if (report.kind === "invalid") return rejected(report.error);
  return withShown(parseShownReport(shown), (context, step) => reportStepProgress(context, step, report.value));
}

export async function correctStepAction(shown: ShownReport, _state: ActionState, form: FormData): Promise<ApplyResult> {
  const status = parseTaskStatus(form.get("status"));
  if (status.kind === "invalid") return rejected(status.error);
  return withShown(parseShownReport(shown), (context, step) => correctStep(context, step, status.value));
}

export async function confirmGoalAction(shown: ShownRecord): Promise<ApplyResult> {
  return withShown(parseShown(shown), confirmGoal);
}

export async function changeGoalCategoryAction(
  shown: ShownRecord,
  _state: ActionState,
  form: FormData,
): Promise<ApplyResult> {
  const category = parseCategory(form.get("category"));
  if (category.kind === "invalid") return rejected(category.error);
  return withShown(parseShown(shown), (context, goal) => changeGoalCategory(context, goal, category.value));
}
