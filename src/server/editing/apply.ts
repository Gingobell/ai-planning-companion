import { Temporal } from "temporal-polyfill";
import { checkPlannedChanges } from "@/domain/editing/chat-changes";
import { editBlock, type BlockChange } from "@/domain/editing/edit-block";
import { editTask, type TaskChange } from "@/domain/editing/edit-task";
import { undoEdit } from "@/domain/editing/undo-edit";
import type { EditedRecord, Id, PlanEdit, Task, TimeBlock, User } from "@/domain/records";
import type { SaveResult } from "@/domain/repositories";
import type { ScopedRepositories } from "@/data/scoped-repositories";
import {
  explainBlockConflict,
  explainPlannedConflict,
  explainTaskConflict,
  explainUndoConflict,
} from "@/server/editing/explain";
import { replanReminders } from "@/server/preferences/apply";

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

const error = (message: string): EditOutcome => ({ status: "error", error: message });
const MISSING = error("This item no longer exists. Reload to see the latest plan.");
const CHANGED = error("This was changed since you opened it. Reload to see the latest version and try again.");
const NOT_SAVED = error("Not saved, please try again.");
const NOTHING_TO_UNDO = error("There is nothing to undo.");
const LIST_CLOSED = error("These changes were already applied, dropped or replaced by a newer list.");

interface RecordStore<T> {
  save(record: T): Promise<SaveResult<T>>;
  remove(id: Id, version?: number): Promise<boolean>;
}

// Saves `after` on top of `before` (its version is already set), or removes `before` when there is no `after`.
// Both check the version, so a record another page changed meanwhile is left as it is (security review of #16).
async function write<T extends Task | TimeBlock>(
  store: RecordStore<T>,
  before: T | undefined,
  after: T | undefined,
): Promise<{ before?: T; after?: T } | undefined> {
  if (after !== undefined) {
    const result = await store.save(after);
    if (result.kind !== "saved") return undefined;
    return before === undefined ? { after: result.record } : { before, after: result.record };
  }
  if (before === undefined) return undefined;
  return (await store.remove(before.id, before.version)) ? { before } : undefined;
}

async function perform(repos: ScopedRepositories, planned: EditedRecord): Promise<EditedRecord | undefined> {
  if (planned.target === "task") {
    const done = await write<Task>(repos.tasks, planned.before, planned.after);
    return done && { target: "task", ...done };
  }
  const done = await write<TimeBlock>(repos.timeBlocks, planned.before, planned.after);
  return done && { target: "time-block", ...done };
}

// The write that takes a done change back: the old record on top of the new version, or the new one removed.
function inverse(done: EditedRecord): EditedRecord {
  const version = done.after?.version ?? 0;
  if (done.target === "task") {
    const restored = done.before && { ...done.before, version };
    return { target: "task", ...(done.after && { before: done.after }), ...(restored && { after: restored }) };
  }
  const restored = done.before && { ...done.before, version };
  return { target: "time-block", ...(done.after && { before: done.after }), ...(restored && { after: restored }) };
}

async function revert(repos: ScopedRepositories, done: EditedRecord[]): Promise<void> {
  for (const change of [...done].reverse()) await perform(repos, inverse(change));
}

// The repositories save one record at a time, so a change of several records is made all or nothing by hand:
// when a save fails, the saves already made are taken back (PRD Section 6).
async function performAll(repos: ScopedRepositories, planned: EditedRecord[]): Promise<EditedRecord[] | undefined> {
  const done: EditedRecord[] = [];
  for (const change of planned) {
    const result = await perform(repos, change);
    if (result === undefined) {
      await revert(repos, done);
      return undefined;
    }
    done.push(result);
  }
  return done;
}

const touchesBlocks = (changes: EditedRecord[]) => changes.some((change) => change.target === "time-block");

// Reminders follow accepted blocks, so a moved or removed block replans them through Sihui's rules (#31).
async function finish(context: EditContext, user: User | undefined, changes: EditedRecord[]): Promise<EditOutcome> {
  if (user !== undefined && touchesBlocks(changes)) {
    const replanned = await replanReminders(context, user);
    if (replanned.status === "error") return replanned;
  }
  return { status: "saved", changes };
}

// Saves the planned changes and the undo record for them, or nothing at all.
async function commit(context: EditContext, user: User | undefined, planned: EditedRecord[]): Promise<EditOutcome> {
  const { repos, now } = context;
  const done = await performAll(repos, planned);
  if (done === undefined) return NOT_SAVED;
  const edit: PlanEdit = {
    id: context.newId(),
    userId: context.userId,
    version: 0,
    changes: done,
    madeAt: now,
    status: "applied",
  };
  if ((await repos.planEdits.save(edit)).kind !== "saved") {
    await revert(repos, done);
    return NOT_SAVED;
  }
  await dropEarlierEdits(repos, edit.id);
  return finish(context, user, done);
}

// Only the latest edit can be undone, so earlier ones are removed: old titles and times are not kept, and the
// table stays one row per user (security review of #16). One left behind by a failed remove is never chosen,
// because undo always takes the latest.
async function dropEarlierEdits(repos: ScopedRepositories, latestId: Id): Promise<void> {
  const earlier = (await repos.planEdits.list()).filter((edit) => edit.id !== latestId);
  await Promise.all(earlier.map((edit) => repos.planEdits.remove(edit.id)));
}

async function loadPlan(repos: ScopedRepositories) {
  const [user, tasks, blocks, commitments] = await Promise.all([
    repos.user.get(),
    repos.tasks.list(),
    repos.timeBlocks.list(),
    repos.fixedCommitments.list(),
  ]);
  return { user, tasks, blocks, commitments, timeZone: user?.timeZone ?? "UTC" };
}

// Moves or removes one block (PRD US-02, issue #16). The task and its deadline are never changed.
export async function editBlockTime(context: EditContext, edit: BlockEdit): Promise<EditOutcome> {
  const { repos, now } = context;
  const block = await repos.timeBlocks.get(edit.blockId);
  if (block === undefined) return MISSING;
  if (block.version !== edit.version) return CHANGED;
  const plan = await loadPlan(repos);
  const task = plan.tasks.find((candidate) => candidate.id === block.taskId);
  const result = editBlock({
    block,
    change: edit.change,
    task,
    blocks: plan.blocks,
    commitments: plan.commitments,
    now,
  });
  switch (result.kind) {
    case "unchanged":
      return { status: "saved", changes: [] };
    case "conflict":
      return error(explainBlockConflict(result.conflict, plan));
    case "moved":
      return commit(context, plan.user, [{ target: "time-block", before: block, after: result.block }]);
    case "removed":
      return commit(context, plan.user, [{ target: "time-block", before: block }]);
  }
}

// Changes one task's details (PRD US-02, issue #16).
export async function editTaskDetails(context: EditContext, edit: TaskEdit): Promise<EditOutcome> {
  const { repos, now } = context;
  const task = await repos.tasks.get(edit.taskId);
  if (task === undefined) return MISSING;
  if (task.version !== edit.version) return CHANGED;
  const [plan, goals] = await Promise.all([loadPlan(repos), repos.goals.list()]);
  const result = editTask({ task, change: edit.change, blocks: plan.blocks, goals, now });
  switch (result.kind) {
    case "unchanged":
      return { status: "saved", changes: [] };
    case "conflict":
      return error(explainTaskConflict(task, result.conflict, plan));
    case "edited":
      return commit(context, plan.user, [{ target: "task", before: task, after: result.task }]);
  }
}

// Latest first; edits made in the same instant fall back to their ids, so the order is always the same.
function latestEdit(edits: PlanEdit[]): PlanEdit | undefined {
  return edits.toSorted((a, b) => Temporal.Instant.compare(b.madeAt, a.madeAt) || b.id.localeCompare(a.id))[0];
}

// Undoes the latest direct edit, once (issue #16).
export async function undoLastEdit(context: EditContext): Promise<EditOutcome> {
  const { repos, now } = context;
  const [plan, edits] = await Promise.all([loadPlan(repos), repos.planEdits.list()]);
  // A proposed list was never applied, so it is not undone; it is answered with Apply changes or Keep as is.
  const result = undoEdit({
    edit: latestEdit(edits.filter((edit) => edit.status !== "proposed")),
    tasks: plan.tasks,
    blocks: plan.blocks,
    commitments: plan.commitments,
    now,
  });
  if (result.kind === "nothing-to-undo") return NOTHING_TO_UNDO;
  if (result.kind === "conflict") return error(explainUndoConflict(result.conflict, plan));

  // Marked first, with its version checked, so two undo presses at once restore the records only once.
  const marked = await repos.planEdits.save(result.edit);
  if (marked.kind !== "saved") return NOTHING_TO_UNDO;
  const find = <T extends { id: Id }>(records: T[], id: Id) => records.find((record) => record.id === id);
  const planned = result.writes.map((undo): EditedRecord => {
    const id = "remove" in undo ? undo.remove : undo.save.id;
    if (undo.target === "task") {
      return { target: "task", before: find(plan.tasks, id), after: "save" in undo ? undo.save : undefined };
    }
    return { target: "time-block", before: find(plan.blocks, id), after: "save" in undo ? undo.save : undefined };
  });
  const done = await performAll(repos, planned);
  if (done === undefined) {
    await repos.planEdits.save({ ...marked.record, status: "applied" });
    return NOT_SAVED;
  }
  return finish(context, plan.user, done);
}

// Saves changes made in chat (#17) the same way as a direct edit: all or nothing, with an undo record and
// reminders replanned. The caller has already checked them with planChatChanges.
export async function commitPlannedChanges(context: EditContext, planned: EditedRecord[]): Promise<EditOutcome> {
  if (planned.length === 0) return { status: "saved", changes: [] };
  return commit(context, await context.repos.user.get(), planned);
}

// Saves a list of changes that waits for the user to confirm it (PRD Section 6 "Plan changes"). The plan itself
// does not change. Only the latest list is shown, so earlier lists are dropped.
export async function proposeChanges(context: EditContext, planned: EditedRecord[]): Promise<EditOutcome> {
  const { repos } = context;
  const proposal: PlanEdit = {
    id: context.newId(),
    userId: context.userId,
    version: 0,
    changes: planned,
    madeAt: context.now,
    status: "proposed",
  };
  // "conflict" means a retry of the same message already saved it.
  if ((await repos.planEdits.save(proposal)).kind === "not-found") return NOT_SAVED;
  const earlier = (await repos.planEdits.list()).filter(
    (edit) => edit.status === "proposed" && edit.id !== proposal.id,
  );
  await Promise.all(earlier.map((edit) => repos.planEdits.remove(edit.id)));
  return { status: "saved", changes: [] };
}

// Applies a listed change after the user confirms it. It is checked again on the latest saved plan, so a record
// changed meanwhile is never overwritten; a list that no longer fits is explained, dropped and nothing is saved.
export async function confirmProposal(context: EditContext, proposalId: Id): Promise<EditOutcome> {
  const { repos, now } = context;
  const proposal = await repos.planEdits.get(proposalId);
  if (proposal?.status !== "proposed") return LIST_CLOSED;
  const plan = await loadPlan(repos);
  const state = { tasks: plan.tasks, blocks: plan.blocks, commitments: plan.commitments, now };
  const conflict = checkPlannedChanges(proposal.changes, state);
  if (conflict !== undefined) {
    await repos.planEdits.remove(proposal.id);
    return error(explainPlannedConflict(conflict, plan));
  }
  // The commit keeps only its own undo record, so the answered list is removed with the earlier edits.
  return commit(context, plan.user, proposal.changes);
}

// Keep as is: drops the list and leaves the plan as it is. Returns whether there was a list to drop.
export async function declineProposal(context: EditContext, proposalId: Id): Promise<boolean> {
  const proposal = await context.repos.planEdits.get(proposalId);
  if (proposal?.status !== "proposed") return false;
  return context.repos.planEdits.remove(proposal.id, proposal.version);
}
