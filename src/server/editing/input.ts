import { z } from "zod";
import type { BlockEdit, TaskEdit } from "@/server/editing/apply";
import { instant, recordId } from "@/server/input-schemas";

// Server actions are public endpoints: anyone signed in can call them with any arguments, not only through a
// page. Every argument of the editing actions is checked here first (Definition of Done item 7). Whether a value
// makes sense for the plan (an estimate of 0 minutes, a deadline in the past) is left to the rules, which say why.

export type Parsed<T> = { kind: "ok"; value: T } | { kind: "invalid"; error: string };

const INVALID: Parsed<never> = {
  kind: "invalid",
  error: "Something went wrong. Please reload the page and try again.",
};

const version = z.number().int().min(1);
// A title or category the user types; the rules trim it and refuse an empty one.
const MAX_TITLE_LENGTH = 200;
const text = z.string().max(MAX_TITLE_LENGTH);

const blockMoveSchema = z.object({ blockId: recordId, version, start: instant, end: instant });
const blockRemoveSchema = z.object({ blockId: recordId, version });

// Strict, so fields a direct edit may not touch (status, owner, id) are refused instead of dropped.
const taskChangeSchema = z
  .object({
    title: text,
    category: text,
    deadline: instant.nullable(),
    priority: z.enum(["low", "medium", "high"]),
    estimatedMinutes: z.number().finite().nullable(),
    goalId: recordId.nullable(),
  })
  .partial()
  .strict();
const taskEditSchema = z.object({ taskId: recordId, version, change: taskChangeSchema });

function parse<S extends z.ZodType, T>(schema: S, input: unknown, build: (parsed: z.infer<S>) => T): Parsed<T> {
  const result = schema.safeParse(input);
  return result.success ? { kind: "ok", value: build(result.data) } : INVALID;
}

export function parseBlockMove(input: unknown): Parsed<BlockEdit> {
  return parse(blockMoveSchema, input, ({ blockId, version, start, end }) => ({
    blockId,
    version,
    change: { kind: "move", start, end },
  }));
}

export function parseBlockRemove(input: unknown): Parsed<BlockEdit> {
  return parse(blockRemoveSchema, input, ({ blockId, version }) => ({ blockId, version, change: { kind: "remove" } }));
}

export function parseTaskEdit(input: unknown): Parsed<TaskEdit> {
  return parse(taskEditSchema, input, (parsed) => parsed);
}
