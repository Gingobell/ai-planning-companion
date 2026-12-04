import type { BlockConflict } from "@/domain/editing/edit-block";
import type { TaskConflict } from "@/domain/editing/edit-task";
import type { FixedCommitment, Id, PlanEdit, Task, TimeBlock } from "@/domain/records";

export interface UndoInput {
  // The user's latest edit, if any.
  edit: PlanEdit | undefined;
  tasks: Task[];
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
}

export type UndoWrite =
  | { target: "task"; save: Task }
  | { target: "time-block"; save: TimeBlock }
  | { target: "task" | "time-block"; remove: Id };

export type UndoConflict =
  | { reason: "changed-since" }
  | { reason: "block-time"; conflict: BlockConflict }
  | {
      reason: "task-deadline";
      conflict: Extract<TaskConflict, { reason: "blocks-after-deadline" | "blocks-need-deadline" }>;
    };

export type UndoResult =
  | { kind: "undo"; writes: UndoWrite[]; edit: PlanEdit }
  | { kind: "nothing-to-undo" }
  | { kind: "conflict"; conflict: UndoConflict };

export function undoEdit(input: UndoInput): UndoResult {
  void input;
  return { kind: "nothing-to-undo" };
}
