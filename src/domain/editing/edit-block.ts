import type { FixedCommitment, Task, TimeBlock } from "@/domain/records";

export type BlockChange = { kind: "move"; start: string; end: string } | { kind: "remove" };

export interface EditBlockInput {
  block: TimeBlock;
  change: BlockChange;
  // The block's task, for its deadline.
  task: Task | undefined;
  // All of the user's blocks; the edited one may be among them.
  blocks: TimeBlock[];
  commitments: FixedCommitment[];
  now: string;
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

export function editBlock(input: EditBlockInput): EditBlockResult {
  void input;
  return { kind: "unchanged" };
}
