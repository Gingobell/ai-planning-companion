import { blockTimeConflict, type BlockConflict } from "@/domain/editing/edit-block";
import { deadlineConflict, type DeadlineConflict } from "@/domain/editing/edit-task";
import type { EditedRecord, FixedCommitment, Id, PlanEdit, Task, TimeBlock } from "@/domain/records";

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
  | { reason: "task-deadline"; conflict: DeadlineConflict };

export type UndoResult =
  | { kind: "undo"; writes: UndoWrite[]; edit: PlanEdit }
  | { kind: "nothing-to-undo" }
  | { kind: "conflict"; conflict: UndoConflict };

type Stored = Map<Id, Task | TimeBlock>;

// The edit can be undone only while every record is still as the edit left it: a later change is never
// overwritten (PRD Section 6). The restored record is saved on top of the current version.
function restore(change: EditedRecord, current: Stored): UndoWrite | undefined {
  const id = (change.after ?? change.before)?.id;
  if (id === undefined) return undefined;
  const stored = current.get(id);
  const untouched = change.after === undefined ? stored === undefined : stored?.version === change.after.version;
  if (!untouched) return undefined;
  if (change.before === undefined) return { target: change.target, remove: id };
  const version = stored?.version ?? 0;
  return change.target === "task"
    ? { target: "task", save: { ...change.before, version } }
    : { target: "time-block", save: { ...change.before, version } };
}

function afterWrites<T extends Task | TimeBlock>(records: T[], writes: UndoWrite[], target: UndoWrite["target"]): T[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  for (const write of writes) {
    if (write.target !== target) continue;
    if ("remove" in write) byId.delete(write.remove);
    else byId.set(write.save.id, write.save as T);
  }
  return [...byId.values()];
}

// Undoes the latest direct edit, once (issue #16). A restored block must still fit its time and a restored
// deadline must still cover its task's blocks; otherwise the conflict is explained and nothing changes.
export function undoEdit(input: UndoInput): UndoResult {
  const { edit } = input;
  if (edit === undefined || edit.status === "undone") return { kind: "nothing-to-undo" };
  const tasks: Stored = new Map(input.tasks.map((task) => [task.id, task]));
  const blocks: Stored = new Map(input.blocks.map((block) => [block.id, block]));
  const writes: UndoWrite[] = [];
  for (const change of edit.changes) {
    const write = restore(change, change.target === "task" ? tasks : blocks);
    if (write === undefined) return { kind: "conflict", conflict: { reason: "changed-since" } };
    writes.push(write);
  }

  const restoredTasks = afterWrites(input.tasks, writes, "task");
  const restoredBlocks = afterWrites(input.blocks, writes, "time-block");
  for (const write of writes) {
    if ("remove" in write) continue;
    if (write.target === "time-block") {
      const task = restoredTasks.find((candidate) => candidate.id === write.save.taskId);
      const context = { task, blocks: restoredBlocks, commitments: input.commitments, now: input.now, restoring: true };
      const conflict = blockTimeConflict(write.save, context);
      if (conflict !== undefined) return { kind: "conflict", conflict: { reason: "block-time", conflict } };
    } else {
      const conflict = deadlineConflict(write.save, restoredBlocks);
      if (conflict !== undefined) return { kind: "conflict", conflict: { reason: "task-deadline", conflict } };
    }
  }
  return { kind: "undo", writes, edit: { ...edit, status: "undone" } };
}
