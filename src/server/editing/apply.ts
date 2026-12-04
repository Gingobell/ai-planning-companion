import type { BlockChange } from "@/domain/editing/edit-block";
import type { TaskChange } from "@/domain/editing/edit-task";
import type { EditedRecord, Id } from "@/domain/records";
import type { ScopedRepositories } from "@/data/scoped-repositories";

// The work behind the direct editing actions (#16), kept apart from Next.js so it runs in tests on the
// in-memory store. Every read and write goes through the signed-in user's scoped repositories.

export interface EditContext {
  repos: ScopedRepositories;
  userId: Id;
  now: string;
  // A new unique id for the undo record.
  newId: () => Id;
}

export type EditOutcome = { status: "saved"; changes: EditedRecord[] } | { status: "error"; error: string };

export interface BlockEdit {
  blockId: Id;
  // The version the user saw, so an edit on a stale page never overwrites a newer change.
  version: number;
  change: BlockChange;
}

export interface TaskEdit {
  taskId: Id;
  version: number;
  change: TaskChange;
}

const NOT_BUILT: EditOutcome = { status: "error", error: "Not built yet." };

export async function editBlockTime(context: EditContext, edit: BlockEdit): Promise<EditOutcome> {
  void context;
  void edit;
  return NOT_BUILT;
}

export async function editTaskDetails(context: EditContext, edit: TaskEdit): Promise<EditOutcome> {
  void context;
  void edit;
  return NOT_BUILT;
}

export async function undoLastEdit(context: EditContext): Promise<EditOutcome> {
  void context;
  return NOT_BUILT;
}
