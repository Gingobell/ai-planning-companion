import { Temporal } from "temporal-polyfill";
import { overlaps } from "@/domain/scheduling/next-steps";
import type { FixedCommitment, Task, TimeBlock, TimeInterval } from "@/domain/records";

export type BlockChange = { kind: "move"; start: string; end: string } | { kind: "remove" };

export interface BlockContext {
  // The block's task, for its deadline.
  task: Task | undefined;
  // All of the user's blocks; the edited one may be among them.
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
  // Undo may put a block back where it was although it has started, as long as it has not ended: the user moved
  // it away from there, so the time is not new to them (#107). A new time must always start in the future.
  restoring?: boolean;
}

export interface EditBlockInput extends BlockContext {
  block: TimeBlock;
  change: BlockChange;
}

export type BlockConflict =
  | { reason: "end-not-after-start" }
  | { reason: "in-the-past" }
  | { reason: "after-deadline"; deadline: string }
  | { reason: "overlaps-block"; other: TimeBlock }
  | { reason: "overlaps-commitment"; other: FixedCommitment };

export type EditBlockResult =
  | { kind: "moved"; block: TimeBlock }
  | { kind: "removed"; block: TimeBlock }
  | { kind: "unchanged" }
  | { kind: "conflict"; conflict: BlockConflict };

const before = (a: string, b: string) => Temporal.Instant.compare(a, b) < 0;

// Why a block cannot sit at this time, or undefined when it can. Undo runs the same check before it restores a
// block, so a restored block never lands on a time that has been taken or has ended (PRD Section 6).
export function blockTimeConflict(block: TimeBlock, context: BlockContext): BlockConflict | undefined {
  if (!before(block.start, block.end)) return { reason: "end-not-after-start" };
  const passed = context.restoring === true ? !before(context.now, block.end) : before(block.start, context.now);
  if (passed) return { reason: "in-the-past" };
  const deadline = context.task?.deadline?.at;
  if (deadline !== undefined && before(deadline, block.end)) return { reason: "after-deadline", deadline };
  const busy = (other: TimeInterval) => overlaps(other, block);
  const otherBlock = context.blocks.find((other) => other.id !== block.id && busy(other));
  if (otherBlock !== undefined) return { reason: "overlaps-block", other: otherBlock };
  const commitment = context.commitments.find(busy);
  return commitment === undefined ? undefined : { reason: "overlaps-commitment", other: commitment };
}

const sameInstant = (a: string, b: string) => Temporal.Instant.compare(a, b) === 0;

// One direct edit of one block (PRD US-02). The result holds only the block, so the task and its deadline are
// never changed by moving its time (issue #16).
export function editBlock(input: EditBlockInput): EditBlockResult {
  const { block, change } = input;
  if (change.kind === "remove") return { kind: "removed", block };
  if (sameInstant(change.start, block.start) && sameInstant(change.end, block.end)) return { kind: "unchanged" };
  const moved = { ...block, start: change.start, end: change.end };
  const conflict = blockTimeConflict(moved, input);
  return conflict === undefined ? { kind: "moved", block: moved } : { kind: "conflict", conflict };
}
