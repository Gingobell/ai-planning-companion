import { Temporal } from "temporal-polyfill";
import { blockTimeConflict, type BlockConflict } from "@/domain/editing/edit-block";
import { deadlineConflict, editTask, type TaskChange, type TaskConflict } from "@/domain/editing/edit-task";
import type { UndoConflict } from "@/domain/editing/undo-edit";
import type { EditedRecord, FixedCommitment, Goal, Id, Task, TimeBlock, TimeInterval } from "@/domain/records";

// One change the user asks for in chat. statedByUser is false when the assistant chose the new value, which
// makes it the assistant's own proposal (PRD Section 6 "Plan changes").
export type ChatChange =
  | { kind: "move-block"; blockId: Id; start: string; end: string; statedByUser: boolean }
  | { kind: "remove-block"; blockId: Id; statedByUser: boolean }
  | { kind: "edit-task"; taskId: Id; change: TaskChange; statedByUser: boolean };

export interface PlanState {
  tasks: Task[];
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
}

export interface ChatChangesInput extends PlanState {
  changes: ChatChange[];
  goals: Goal[];
}

// A refused block keeps the block as it is and the time it was asked to move to, which the reply names.
export type RefusedChange =
  | { target: "time-block"; block: TimeBlock; proposed: TimeInterval; conflict: BlockConflict }
  | { target: "task"; task: Task; conflict: TaskConflict };

export interface ChatChangesResult {
  planned: EditedRecord[];
  refused: RefusedChange[];
  // An explicit edit to one item applies at once; edits to several blocks, or changes the assistant chose,
  // wait for the user to confirm the list.
  needsConfirmation: boolean;
}

// Same reasons as undo: a record changed since the list was made, or a time or deadline that no longer fits.
export type PlannedConflict = UndoConflict;

const recordId = (change: ChatChange) => (change.kind === "edit-task" ? change.taskId : change.blockId);
const sameInstant = (a: string, b: string) => Temporal.Instant.compare(a, b) === 0;

interface Touched {
  target: "task" | "time-block";
  before: Task | TimeBlock;
  stated: boolean;
}

interface Attempt {
  planned: EditedRecord[];
  refused: RefusedChange[];
  stated: boolean;
}

const durationOf = ({ start, end }: TimeInterval) => Temporal.Instant.from(start).until(Temporal.Instant.from(end));

// A time the assistant chose for a block is its suggestion, so when it overlaps another block or a fixed
// commitment the block starts when that ends instead, keeping the length the assistant chose (Sihui's review of
// #93). Earlier changes keep their times; later ones are placed after them. A time the user stated is never moved,
// and every block is still checked afterwards, so one that now ends after its deadline is refused.
function placeChosenTimes(
  changes: ChatChange[],
  blocks: Map<Id, TimeBlock>,
  tasks: Map<Id, Task>,
  input: ChatChangesInput,
) {
  const chosen = changes.filter(
    (change): change is Extract<ChatChange, { kind: "move-block" }> =>
      change.kind === "move-block" && !change.statedByUser && blocks.has(change.blockId),
  );
  const waiting = new Set(chosen.map((change) => change.blockId));
  for (const { blockId } of chosen) {
    waiting.delete(blockId);
    let block = blocks.get(blockId) as TimeBlock;
    const others = [...blocks.values()].filter((other) => !waiting.has(other.id));
    const context = { task: tasks.get(block.taskId), blocks: others, commitments: input.commitments, now: input.now };
    // Each step starts after one more block or commitment, so the loop ends within that many steps.
    for (let step = 0; step <= others.length + input.commitments.length; step++) {
      const conflict = blockTimeConflict(block, context);
      if (conflict?.reason !== "overlaps-block" && conflict?.reason !== "overlaps-commitment") break;
      const start = conflict.other.end;
      const end = Temporal.Instant.from(start).add(durationOf(block)).toString();
      block = { ...block, start, end };
    }
    blocks.set(blockId, block);
  }
}

function attempt(changes: ChatChange[], input: ChatChangesInput): Attempt {
  const tasks = new Map(input.tasks.map((task) => [task.id, task]));
  const blocks = new Map(input.blocks.map((block) => [block.id, block]));
  const touched = new Map<Id, Touched>();
  const refused: RefusedChange[] = [];
  const touch = (id: Id, target: Touched["target"], before: Task | TimeBlock, stated: boolean) => {
    const earlier = touched.get(id);
    touched.set(id, { target, before: earlier?.before ?? before, stated: (earlier?.stated ?? true) && stated });
  };

  for (const change of changes) {
    if (change.kind === "edit-task") {
      const task = tasks.get(change.taskId);
      if (task === undefined) continue;
      const result = editTask({
        task,
        change: change.change,
        blocks: [...blocks.values()],
        goals: input.goals,
        now: input.now,
      });
      if (result.kind === "conflict") refused.push({ target: "task", task, conflict: result.conflict });
      if (result.kind !== "edited") continue;
      touch(task.id, "task", task, change.statedByUser);
      tasks.set(task.id, result.task);
      continue;
    }
    const block = blocks.get(change.blockId);
    if (block === undefined) continue;
    if (change.kind === "remove-block") {
      blocks.delete(block.id);
    } else {
      if (sameInstant(change.start, block.start) && sameInstant(change.end, block.end)) continue;
      blocks.set(block.id, { ...block, start: change.start, end: change.end });
    }
    touch(block.id, "time-block", block, change.statedByUser);
  }

  placeChosenTimes(changes, blocks, tasks, input);

  // Every changed record is checked against the plan after all changes, so two blocks can swap times.
  const finalBlocks = [...blocks.values()];
  const planned: EditedRecord[] = [];
  for (const [id, { target, before }] of touched) {
    if (target === "time-block") {
      const after = blocks.get(id);
      const original = before as TimeBlock;
      if (after !== undefined) {
        const context = {
          task: tasks.get(after.taskId),
          blocks: finalBlocks,
          commitments: input.commitments,
          now: input.now,
        };
        const conflict = blockTimeConflict(after, context);
        if (conflict !== undefined) {
          refused.push({
            target: "time-block",
            block: original,
            proposed: { start: after.start, end: after.end },
            conflict,
          });
        }
      }
      planned.push(after === undefined ? { target, before: original } : { target, before: original, after });
    } else {
      const after = tasks.get(id) as Task;
      const conflict = deadlineConflict(after, finalBlocks);
      if (conflict !== undefined) refused.push({ target: "task", task: before as Task, conflict });
      planned.push({ target, before: before as Task, after });
    }
  }
  const stated = [...touched.values()].every((record) => record.stated);
  return { planned, refused, stated };
}

const refusedId = (refused: RefusedChange) => (refused.target === "task" ? refused.task.id : refused.block.id);

// Changes asked for in chat, checked by the same rules as direct edits (PRD US-02). A change with a conflict is
// refused with its reason and the others are planned without it; nothing is saved here.
export function planChatChanges(input: ChatChangesInput): ChatChangesResult {
  let active = input.changes;
  const refused: RefusedChange[] = [];
  for (;;) {
    const result = attempt(active, input);
    if (result.refused.length === 0) {
      const blocks = result.planned.filter((change) => change.target === "time-block").length;
      const needsConfirmation = result.planned.length > 0 && (blocks > 1 || !result.stated);
      return { planned: result.planned, refused, needsConfirmation };
    }
    refused.push(...result.refused);
    const ids = new Set(result.refused.map(refusedId));
    active = active.filter((change) => !ids.has(recordId(change)));
  }
}

// Re-checks a listed change against the latest saved plan before it is applied: every record must still be at
// the version the list was made from, and every new time and deadline must still fit (PRD Section 6).
export function checkPlannedChanges(planned: EditedRecord[], state: PlanState): PlannedConflict | undefined {
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const blocks = new Map(state.blocks.map((block) => [block.id, block]));
  for (const change of planned) {
    const before = change.before;
    if (before === undefined) continue;
    const current = change.target === "task" ? tasks.get(before.id) : blocks.get(before.id);
    if (current?.version !== before.version) return { reason: "changed-since" };
  }
  for (const change of planned) {
    if (change.target === "task") {
      if (change.after !== undefined) tasks.set(change.after.id, change.after);
    } else if (change.after === undefined) {
      if (change.before !== undefined) blocks.delete(change.before.id);
    } else {
      blocks.set(change.after.id, change.after);
    }
  }
  const finalBlocks = [...blocks.values()];
  for (const change of planned) {
    if (change.after === undefined) continue;
    if (change.target === "time-block") {
      const context = {
        task: tasks.get(change.after.taskId),
        blocks: finalBlocks,
        commitments: state.commitments,
        now: state.now,
      };
      const conflict = blockTimeConflict(change.after, context);
      if (conflict !== undefined) return { reason: "block-time", conflict };
    } else {
      const conflict = deadlineConflict(change.after, finalBlocks);
      if (conflict !== undefined) return { reason: "task-deadline", conflict };
    }
  }
  return undefined;
}
