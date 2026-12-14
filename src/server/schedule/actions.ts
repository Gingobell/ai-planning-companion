"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import { z } from "zod";
import type { ApplyContext, ApplyResult } from "@/server/preferences/apply";
import { MAX_TEXT_LENGTH } from "@/server/preferences/input";
import { recordId } from "@/server/input-schemas";
import { addCommitment, removeCommitment } from "@/server/schedule/commitments";
import { getCurrentUser } from "@/server/session";

// Server actions for fixed commitments on Today and Week (#104). Each reads the signed-in user through
// getCurrentUser(), never a user id from the request, and checks every argument before it reaches the rules.

const INVALID = "Something went wrong. Please reload the page and try again.";

const newCommitment = z.object({
  id: recordId,
  title: z.string().max(MAX_TEXT_LENGTH),
  date: z.string().max(10),
  start: z.string().max(5),
  end: z.string().max(5),
});

const shown = z.object({ id: recordId, version: z.number().int().min(0) });

async function withContext(work: (context: ApplyContext) => Promise<ApplyResult>): Promise<ApplyResult> {
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." };
  const result = await work({ repos: current.repos, userId: current.id, now: Temporal.Now.instant().toString() });
  refresh();
  return result;
}

export async function addCommitmentAction(input: unknown): Promise<ApplyResult> {
  const parsed = newCommitment.safeParse(input);
  if (!parsed.success) return { status: "error", error: INVALID };
  return withContext((context) => addCommitment(context, parsed.data));
}

export async function removeCommitmentAction(input: unknown): Promise<ApplyResult> {
  const parsed = shown.safeParse(input);
  if (!parsed.success) return { status: "error", error: INVALID };
  return withContext((context) => removeCommitment(context, parsed.data));
}
