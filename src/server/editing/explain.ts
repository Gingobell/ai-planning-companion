import type { BlockConflict } from "@/domain/editing/edit-block";
import type { TaskConflict } from "@/domain/editing/edit-task";
import type { PlannedConflict } from "@/domain/editing/chat-changes";
import type { UndoConflict } from "@/domain/editing/undo-edit";
import type { Task } from "@/domain/records";
import { describeBlock, describeDeadline } from "@/server/chat/capture-message";

// What the user reads when a direct edit is refused (PRD Section 6: conflicts are explained, not applied).
// Direct edits make no model call, so these are fixed sentences filled with the saved facts.

export interface ExplainContext {
  tasks: Task[];
  timeZone: string;
}

const titleOf = (taskId: string, tasks: Task[]) => tasks.find((task) => task.id === taskId)?.title;

export function explainBlockConflict(conflict: BlockConflict, { tasks, timeZone }: ExplainContext): string {
  switch (conflict.reason) {
    case "end-not-after-start":
      return "The end time must be after the start time.";
    case "in-the-past":
      return "That time has already passed.";
    case "after-deadline":
      return `That time ends after the deadline, ${describeDeadline(conflict.deadline, timeZone)}. Moving a block never changes the deadline.`;
    case "overlaps-block": {
      const title = titleOf(conflict.other.taskId, tasks);
      const name = title === undefined ? "another block" : `"${title}"`;
      return `That time overlaps ${name}, ${describeBlock(conflict.other, timeZone)}.`;
    }
    case "overlaps-commitment": {
      const { title } = conflict.other;
      const name = title === undefined ? "a fixed commitment" : `"${title}"`;
      return `That time overlaps ${name}, ${describeBlock(conflict.other, timeZone)}.`;
    }
  }
}

export function explainTaskConflict(task: Task, conflict: TaskConflict, { timeZone }: ExplainContext): string {
  switch (conflict.reason) {
    case "empty-title":
      return "The title can't be empty.";
    case "empty-category":
      return "The category can't be empty.";
    case "bad-estimate":
      return "Give the estimate in whole minutes, from 1 minute to 24 hours.";
    case "deadline-in-past":
      return "That deadline has already passed.";
    case "blocks-after-deadline":
      return `"${task.title}" has a block that ends after that, ${describeBlock(conflict.block, timeZone)}. Move or remove the block first.`;
    case "blocks-need-deadline":
      return `"${task.title}" has time blocks, so it needs a deadline. Remove its blocks first.`;
    case "unknown-goal":
      return "That goal no longer exists. Reload to see your goals.";
  }
}

export const CHANGED_SINCE_UNDO = "This can't be undone because it was changed again afterwards.";

export function explainUndoConflict(conflict: UndoConflict, context: ExplainContext): string {
  switch (conflict.reason) {
    case "changed-since":
      return CHANGED_SINCE_UNDO;
    case "block-time":
      return `Can't undo. ${explainBlockConflict(conflict.conflict, context)}`;
    case "task-deadline": {
      const task = context.tasks.find((candidate) =>
        conflict.conflict.reason === "blocks-after-deadline" ? candidate.id === conflict.conflict.block.taskId : false,
      );
      const name = task === undefined ? "This task" : `"${task.title}"`;
      return conflict.conflict.reason === "blocks-after-deadline"
        ? `Can't undo. ${name} now has a block that ends after its earlier deadline, ${describeBlock(conflict.conflict.block, context.timeZone)}.`
        : "Can't undo. The task now has time blocks, so it needs a deadline.";
    }
  }
}

// Why a listed chat change (#17) could not be applied when the user confirmed it.
export function explainPlannedConflict(conflict: PlannedConflict, context: ExplainContext): string {
  switch (conflict.reason) {
    case "changed-since":
      return "I did not make these changes, because the plan changed after I listed them. Ask me again.";
    case "block-time":
      return `I did not make these changes. ${explainBlockConflict(conflict.conflict, context)}`;
    case "task-deadline": {
      const inner = conflict.conflict;
      const task = context.tasks.find(
        (candidate) => inner.reason === "blocks-after-deadline" && candidate.id === inner.block.taskId,
      );
      const reason =
        task === undefined
          ? "A task would be left with blocks after its deadline."
          : explainTaskConflict(task, inner, context);
      return `I did not make these changes. ${reason}`;
    }
  }
}
