import { Temporal } from "temporal-polyfill";
import { localDeadlineToInstant } from "@/domain/capture/plan-capture";
import { listedTasks } from "@/domain/clarification/difficulty-question";
import { planChatChanges, type ChatChange, type RefusedChange } from "@/domain/editing/chat-changes";
import type { TaskChange } from "@/domain/editing/edit-task";
import type { EditedRecord, Id, PlanEdit, Task, TimeBlock } from "@/domain/records";
import type { ScopedRepositories } from "@/data/scoped-repositories";
import { describeBlock, describeDeadline, describeMinutes } from "@/server/chat/capture-message";
import type { CaptureExtractionOutput } from "@/server/chat/capture-schema";
import type { ReplyFacts } from "@/server/chat/reply-schema";
import {
  commitPlannedChanges,
  confirmProposal,
  declineProposal,
  proposeChanges,
  type EditContext,
} from "@/server/editing/apply";
import { explainBlockConflict, explainTaskConflict } from "@/server/editing/explain";

// Changing the saved plan through chat (#17, PRD Section 6 "Plan changes"). The model names blocks and tasks by
// their number in the lists below; every change then goes through the direct editing rules and saving (#16).

// How far ahead the model sees the plan, and how many items at most, so the prompt stays small.
const PLAN_DAYS = 14;
const MAX_PLAN_ITEMS = 30;

export const editId = (messageId: Id) => `${messageId}:edit`;
export const proposalId = (messageId: Id) => `${messageId}:proposal`;

export type PlanChangeFacts = Pick<
  ReplyFacts,
  "planChanged" | "planChangesProposed" | "planChangesRefused" | "planKeptAsIs"
>;

export interface PlanForPrompt {
  blocks: TimeBlock[];
  tasks: Task[];
  lines: { blocks: string[]; tasks: string[] };
}

const byStart = (a: TimeBlock, b: TimeBlock) => Temporal.Instant.compare(a.start, b.start) || a.id.localeCompare(b.id);

function localParts(at: string, timeZone: string) {
  const local = Temporal.Instant.from(at).toZonedDateTimeISO(timeZone);
  const time = local.toPlainTime().toString({ smallestUnit: "minute" });
  const weekday = local.toLocaleString("en-US", { weekday: "short" });
  return { date: local.toPlainDate().toString(), time, weekday };
}

// The accepted blocks of the next two weeks and the open tasks, numbered for the model, with titles and local
// times only (CLAUDE.md: send the model only what the request needs).
export function planForPrompt(tasks: Task[], blocks: TimeBlock[], now: string, timeZone: string): PlanForPrompt {
  const until = Temporal.Instant.from(now).add({ hours: PLAN_DAYS * 24 });
  const upcoming = blocks
    .filter(
      (block) =>
        block.status === "accepted" &&
        Temporal.Instant.compare(block.end, now) > 0 &&
        Temporal.Instant.compare(block.start, until) < 0,
    )
    .sort(byStart)
    .slice(0, MAX_PLAN_ITEMS);
  // The same list the stuck-task question numbers (#19), so one "Open tasks" list serves both.
  const open = listedTasks(tasks);
  const titleOf = (taskId: Id) => tasks.find((task) => task.id === taskId)?.title ?? "Task";
  const blockLine = (block: TimeBlock) => {
    const start = localParts(block.start, timeZone);
    const end = localParts(block.end, timeZone);
    return `"${titleOf(block.taskId)}", ${start.date} (${start.weekday}) ${start.time} to ${end.time}`;
  };
  const taskLine = (task: Task) => {
    if (task.deadline === undefined) return `"${task.title}", no deadline`;
    const due = localParts(task.deadline.at, timeZone);
    return `"${task.title}", due ${due.date} ${due.time}`;
  };
  return { blocks: upcoming, tasks: open, lines: { blocks: upcoming.map(blockLine), tasks: open.map(taskLine) } };
}

type ExtractedChange = NonNullable<CaptureExtractionOutput["planChanges"]>[number];

function taskChangeOf(extracted: ExtractedChange, timeZone: string, now: string): TaskChange | undefined {
  const deadline =
    extracted.removeDeadline === true
      ? null
      : extracted.deadline === undefined
        ? undefined
        : localDeadlineToInstant(extracted.deadline, timeZone, now);
  const change: TaskChange = {
    ...(extracted.title === undefined ? {} : { title: extracted.title }),
    ...(deadline === undefined ? {} : { deadline }),
    ...(extracted.estimateMinutes === undefined ? {} : { estimatedMinutes: extracted.estimateMinutes }),
    ...(extracted.priority === undefined ? {} : { priority: extracted.priority }),
  };
  return Object.keys(change).length === 0 ? undefined : change;
}

// The model's changes as domain changes; one that names no listed item or an impossible time is dropped.
export function chatChangesFrom(
  extracted: ExtractedChange[],
  plan: PlanForPrompt,
  timeZone: string,
  now: string,
): ChatChange[] {
  return extracted.flatMap((change): ChatChange[] => {
    const { statedByUser } = change;
    if (change.action === "edit-task") {
      const task = change.taskIndex === undefined ? undefined : plan.tasks[change.taskIndex];
      const taskChange = taskChangeOf(change, timeZone, now);
      return task === undefined || taskChange === undefined
        ? []
        : [{ kind: "edit-task", taskId: task.id, change: taskChange, statedByUser }];
    }
    const block = change.blockIndex === undefined ? undefined : plan.blocks[change.blockIndex];
    if (block === undefined) return [];
    if (change.action === "remove-block") return [{ kind: "remove-block", blockId: block.id, statedByUser }];
    const start = change.start && localDeadlineToInstant(change.start, timeZone, now);
    const end = change.end && localDeadlineToInstant(change.end, timeZone, now);
    return start === undefined || end === undefined
      ? []
      : [{ kind: "move-block", blockId: block.id, start, end, statedByUser }];
  });
}

const quoted = (title: string | undefined) => `"${title ?? "Task"}"`;

// A saved change reads as done ("Moved"); a listed one waits for Apply changes, so it reads as a step ("Move"),
// which keeps the reply from calling it done (preview check of #93).
export type ChangeState = "saved" | "listed";
const VERBS = {
  saved: { move: "Moved", remove: "Removed", rename: "Renamed" },
  listed: { move: "Move", remove: "Remove", rename: "Rename" },
} as const;

function describeTaskChange(before: Task, after: Task, timeZone: string, state: ChangeState): string[] {
  const name = quoted(before.title);
  const verb = VERBS[state];
  return [
    ...(after.title === before.title ? [] : [`${verb.rename} ${name} to ${quoted(after.title)}`]),
    ...(after.deadline?.at === before.deadline?.at
      ? []
      : [
          after.deadline === undefined
            ? `${verb.remove} the deadline of ${name}`
            : `Set the deadline of ${name} to ${describeDeadline(after.deadline.at, timeZone)}`,
        ]),
    ...(after.estimatedMinutes === before.estimatedMinutes
      ? []
      : [
          after.estimatedMinutes === undefined
            ? `${verb.remove} the estimate of ${name}`
            : `Set the estimate of ${name} to ${describeMinutes(after.estimatedMinutes)}`,
        ]),
    ...(after.priority === before.priority ? [] : [`Set the priority of ${name} to ${after.priority}`]),
  ];
}

// A change as the user reads it, such as 'Moved "Lab 5" from Wed, Nov 25, 9:00 AM to 11:00 AM to ...'.
export function describeChange(
  change: EditedRecord,
  tasks: Task[],
  timeZone: string,
  state: ChangeState = "saved",
): string[] {
  const verb = VERBS[state];
  if (change.target === "task") {
    return change.before === undefined || change.after === undefined
      ? []
      : describeTaskChange(change.before, change.after, timeZone, state);
  }
  const block = change.before ?? change.after;
  if (block === undefined) return [];
  const name = quoted(tasks.find((task) => task.id === block.taskId)?.title);
  if (change.before === undefined || change.after === undefined) {
    return [`${verb.remove} ${name}, ${describeBlock(block, timeZone)}`];
  }
  return [
    `${verb.move} ${name} from ${describeBlock(change.before, timeZone)} to ${describeBlock(change.after, timeZone)}`,
  ];
}

function describeRefused(refused: RefusedChange, tasks: Task[], timeZone: string) {
  const context = { tasks, timeZone };
  if (refused.target === "task") {
    return { item: quoted(refused.task.title), reason: explainTaskConflict(refused.task, refused.conflict, context) };
  }
  const name = quoted(tasks.find((task) => task.id === refused.block.taskId)?.title);
  return {
    // The time the user or the assistant asked for, which is what was not done (Sihui's review of #93).
    item: `${name} to ${describeBlock(refused.proposed, timeZone)}`,
    reason: explainBlockConflict(refused.conflict, context),
  };
}

export interface ChatChangeInput {
  repos: ScopedRepositories;
  userId: Id;
  messageId: Id;
  now: string;
  timeZone: string;
}

const contextFor = (input: ChatChangeInput, id: Id): EditContext => ({
  repos: input.repos,
  userId: input.userId,
  now: input.now,
  newId: () => id,
});

const describeAll = (changes: EditedRecord[], tasks: Task[], timeZone: string, state: ChangeState = "saved") =>
  changes.flatMap((change) => describeChange(change, tasks, timeZone, state));

// A retry of a message whose change was saved before its reply: the saved change is described again, since the
// model may read the message differently the second time (security review of #17).
function savedForMessage(edits: PlanEdit[], messageId: Id, tasks: Task[], timeZone: string) {
  const applied = edits.find((edit) => edit.id === editId(messageId));
  // An edit the user has already undone is not applied or described again.
  if (applied !== undefined) {
    return applied.status === "applied" ? { planChanged: describeAll(applied.changes, tasks, timeZone) } : {};
  }
  const listed = edits.find((edit) => edit.id === proposalId(messageId) && edit.status === "proposed");
  if (listed !== undefined) return { planChangesProposed: describeAll(listed.changes, tasks, timeZone, "listed") };
  return undefined;
}

// Plans the changes on the latest saved records. One explicit change applies at once (its undo record is
// <message id>:edit); changes to several blocks, or chosen by the assistant, are saved as a list to confirm.
export async function applyChatChanges(input: ChatChangeInput, changes: ChatChange[]): Promise<PlanChangeFacts> {
  const { repos, now, timeZone } = input;
  const edits = await repos.planEdits.list();
  const earlier = edits.some((edit) => edit.id === editId(input.messageId) || edit.id === proposalId(input.messageId));
  if (!earlier && changes.length === 0) return {};
  const [tasks, blocks, commitments, goals] = await Promise.all([
    repos.tasks.list(),
    repos.timeBlocks.list(),
    repos.fixedCommitments.list(),
    repos.goals.list(),
  ]);
  const alreadySaved = savedForMessage(edits, input.messageId, tasks, timeZone);
  if (alreadySaved !== undefined) return alreadySaved;
  if (changes.length === 0) return {};
  const result = planChatChanges({ changes, tasks, blocks, commitments, goals, now });
  const refused = result.refused.map((entry) => describeRefused(entry, tasks, timeZone));
  const withRefused = (facts: PlanChangeFacts): PlanChangeFacts =>
    refused.length === 0 ? facts : { ...facts, planChangesRefused: refused };
  if (result.planned.length === 0) return withRefused({});

  if (result.needsConfirmation) {
    const saved = await proposeChanges(contextFor(input, proposalId(input.messageId)), result.planned);
    if (saved.status === "error")
      return withRefused({ planChangesRefused: [{ item: "these changes", reason: saved.error }] });
    return withRefused({ planChangesProposed: describeAll(result.planned, tasks, timeZone, "listed") });
  }
  const described = describeAll(result.planned, tasks, timeZone);
  const saved = await commitPlannedChanges(contextFor(input, editId(input.messageId)), result.planned);
  if (saved.status === "error") {
    return { planChangesRefused: [...refused, { item: described.join("; "), reason: saved.error }] };
  }
  return withRefused({ planChanged: described });
}

// Apply changes or Keep as is on a listed change. A list that changed underneath is explained, not applied.
export async function answerChatProposal(
  input: ChatChangeInput,
  listId: Id,
  reply: "confirm" | "decline",
): Promise<PlanChangeFacts> {
  if (reply === "decline") {
    await declineProposal(contextFor(input, listId), listId);
    return { planKeptAsIs: true };
  }
  const tasks = await input.repos.tasks.list();
  const outcome = await confirmProposal(contextFor(input, editId(input.messageId)), listId);
  if (outcome.status === "error")
    return { planChangesRefused: [{ item: "the listed changes", reason: outcome.error }] };
  return { planChanged: describeAll(outcome.changes, tasks, input.timeZone) };
}
