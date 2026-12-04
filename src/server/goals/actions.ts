"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import type { ApplyContext, ApplyResult } from "@/server/preferences/apply";
import {
  acceptProposedStep,
  confirmGoal,
  correctStep,
  rejectProposedStep,
  renameStep,
  reportStepProgress,
} from "@/server/goals/apply";
import { parseRecordId, parseStepReport, parseStepTitle, parseTaskStatus } from "@/server/goals/input";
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

async function withId(id: unknown, work: (context: ApplyContext, id: string) => Promise<ApplyResult>) {
  const parsed = parseRecordId(id);
  if (parsed.kind === "invalid") return rejected(parsed.error);
  return withContext((context) => work(context, parsed.value));
}

export async function acceptStepAction(taskId: string): Promise<ApplyResult> {
  return withId(taskId, acceptProposedStep);
}

export async function rejectStepAction(taskId: string): Promise<ApplyResult> {
  return withId(taskId, rejectProposedStep);
}

export async function renameStepAction(taskId: string, _state: ActionState, form: FormData): Promise<ApplyResult> {
  const title = parseStepTitle(form);
  if (title.kind === "invalid") return rejected(title.error);
  return withId(taskId, (context, id) => renameStep(context, id, title.value));
}

export async function reportStepAction(taskId: string, kind: string): Promise<ApplyResult> {
  const report = parseStepReport(kind);
  if (report.kind === "invalid") return rejected(report.error);
  return withId(taskId, (context, id) => reportStepProgress(context, id, report.value));
}

export async function correctStepAction(taskId: string, _state: ActionState, form: FormData): Promise<ApplyResult> {
  const status = parseTaskStatus(form.get("status"));
  if (status.kind === "invalid") return rejected(status.error);
  return withId(taskId, (context, id) => correctStep(context, id, status.value));
}

export async function confirmGoalAction(goalId: string): Promise<ApplyResult> {
  return withId(goalId, confirmGoal);
}
