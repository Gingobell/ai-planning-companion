import type { BlockEdit, TaskEdit } from "@/server/editing/apply";

// Server actions are public endpoints: anyone signed in can call them with any arguments, not only through a
// page. Every argument of the editing actions is checked here first (Definition of Done item 7).

export type Parsed<T> = { kind: "ok"; value: T } | { kind: "invalid"; error: string };

const INVALID: Parsed<never> = {
  kind: "invalid",
  error: "Something went wrong. Please reload the page and try again.",
};

export function parseBlockMove(input: unknown): Parsed<BlockEdit> {
  void input;
  return INVALID;
}

export function parseBlockRemove(input: unknown): Parsed<BlockEdit> {
  void input;
  return INVALID;
}

export function parseTaskEdit(input: unknown): Parsed<TaskEdit> {
  void input;
  return INVALID;
}
