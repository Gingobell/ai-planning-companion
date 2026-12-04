"use server";

import { refresh } from "next/cache";
import { Temporal } from "temporal-polyfill";
import {
  editBlockTime,
  editTaskDetails,
  undoLastEdit,
  type EditContext,
  type EditOutcome,
} from "@/server/editing/apply";
import { parseBlockMove, parseBlockRemove, parseTaskEdit, type Parsed } from "@/server/editing/input";
import { getCurrentUser } from "@/server/session";

// Server actions for direct editing (#16), called from the Today, Week and Goals pages. Each reads the signed-in
// user through getCurrentUser(), never a user id from the request, checks every argument (input.ts) and does its
// work in apply.ts. A saved result lists what changed, so the page can show it with an Undo button.

export type { EditOutcome };

async function withContext<T>(parsed: Parsed<T>, work: (context: EditContext, value: T) => Promise<EditOutcome>) {
  if (parsed.kind === "invalid") return { status: "error", error: parsed.error } satisfies EditOutcome;
  const current = await getCurrentUser();
  if (current === undefined) return { status: "error", error: "Please sign in again." } satisfies EditOutcome;
  const context: EditContext = {
    repos: current.repos,
    userId: current.id,
    now: Temporal.Now.instant().toString(),
    newId: () => crypto.randomUUID(),
  };
  const result = await work(context, parsed.value);
  refresh();
  return result;
}

// Moves a block to a new start and end, given as UTC instants, and the block version the page showed.
export async function moveBlockAction(input: {
  blockId: string;
  version: number;
  start: string;
  end: string;
}): Promise<EditOutcome> {
  return withContext(parseBlockMove(input), editBlockTime);
}

export async function removeBlockAction(input: { blockId: string; version: number }): Promise<EditOutcome> {
  return withContext(parseBlockRemove(input), editBlockTime);
}

// Changes any of title, category, deadline (an instant, or null to remove it), priority, estimatedMinutes (or
// null) and goalId (or null). Status is changed through the progress rules instead.
export async function editTaskAction(input: {
  taskId: string;
  version: number;
  change: {
    title?: string;
    category?: string;
    deadline?: string | null;
    priority?: "low" | "medium" | "high";
    estimatedMinutes?: number | null;
    goalId?: string | null;
  };
}): Promise<EditOutcome> {
  return withContext(parseTaskEdit(input), editTaskDetails);
}

export async function undoLastEditAction(): Promise<EditOutcome> {
  return withContext({ kind: "ok", value: undefined }, (context) => undoLastEdit(context));
}
