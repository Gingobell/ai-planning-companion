import { Temporal } from "temporal-polyfill";
import { RouteMark } from "@/components/app-shell/route-mark";
import {
  QuestionAnswers,
  type AskedQuestion,
  type ProposedBlock,
  type ProposedPlanChanges,
} from "@/components/chat/question-answers";
import { intervalMinutes } from "@/domain/scheduling/next-steps";
import { describeBlock, describeDeadline, describeMinutes, describePreference } from "@/server/chat/capture-message";
import { describeChange, editId, proposalId } from "@/server/chat/plan-changes";
import { getCurrentUser } from "@/server/session";

// Today's conversation in the user's time zone (one chat per local day, PRD Section 6).
// Reads the session, so it renders inside Suspense.
export async function ChatThread() {
  const current = await getCurrentUser();
  if (current === undefined) return null;
  const settings = await current.repos.user.get();
  const timeZone = settings?.timeZone ?? "UTC";
  const today = Temporal.Now.zonedDateTimeISO(timeZone).toPlainDate().toString();
  const messages = await current.repos.messages.listByChatDate(today);

  // Answers show only under the latest reply: the questions it asked that are still open, and every time
  // block still waiting for Accept.
  const latest = messages.at(-1);
  const asked: AskedQuestion[] = [];
  const blocks: ProposedBlock[] = [];
  let planChanges: ProposedPlanChanges | undefined;
  let undo: "available" | "done" | undefined;
  if (latest?.role === "assistant") {
    // A reply's id is "<message id>:reply"; a change it made or listed is "<message id>:edit" or ":proposal" (#17).
    const messageId = latest.id.replace(/:reply$/u, "");
    const [questions, tasks, timeBlocks, edit, list] = await Promise.all([
      current.repos.openQuestions.list(),
      current.repos.tasks.list(),
      current.repos.timeBlocks.list(),
      current.repos.planEdits.get(editId(messageId)),
      current.repos.planEdits.get(proposalId(messageId)),
    ]);
    // Kept after Undo, so the reply that made the change still shows it was undone.
    undo = edit?.status === "applied" ? "available" : edit?.status === "undone" ? "done" : undefined;
    if (list?.status === "proposed") {
      planChanges = {
        id: list.id,
        items: list.changes.flatMap((change) => describeChange(change, tasks, timeZone, "listed")),
      };
    }
    const titleOf = (taskId: string | undefined) => tasks.find((task) => task.id === taskId)?.title ?? "";
    for (const question of questions) {
      if (question.status !== "open" || question.askedIn !== latest.id) continue;
      const proposed =
        question.proposedDeadline !== undefined
          ? describeDeadline(question.proposedDeadline, timeZone)
          : question.proposedMinutes !== undefined
            ? describeMinutes(question.proposedMinutes)
            : undefined;
      asked.push({
        id: question.id,
        topic: question.topic,
        taskTitle: titleOf(question.taskId),
        ...(proposed === undefined ? {} : { proposed }),
        ...(question.answerOptions === undefined ? {} : { options: question.answerOptions }),
        ...(question.proposedPreference === undefined
          ? {}
          : { proposal: describePreference(question.proposedPreference) }),
      });
    }
    for (const block of timeBlocks) {
      if (block.status !== "proposed") continue;
      // A block shorter than the task's estimate is the shorter session offered when the whole task does not fit.
      const needed = tasks.find((task) => task.id === block.taskId)?.estimatedMinutes;
      const minutes = intervalMinutes(block);
      blocks.push({
        id: block.id,
        start: block.start,
        taskTitle: titleOf(block.taskId),
        when: describeBlock(block, timeZone),
        ...(needed === undefined || minutes >= needed
          ? {}
          : { shorterSession: `${describeMinutes(minutes)} of ${describeMinutes(needed)}` }),
      });
    }
  }

  if (messages.length === 0) {
    return (
      <p className="text-chat text-muted">Tell me about a goal or task in a sentence, and I will save it first.</p>
    );
  }
  return (
    <ol className="flex flex-col gap-s4" aria-label="Today's conversation">
      {messages.map((message) =>
        message.role === "user" ? (
          <li
            key={message.id}
            className="self-end rounded-lg bg-surface-3 px-s4 py-[calc(var(--s2)+2px)] text-chat break-words whitespace-pre-wrap text-ink-2"
          >
            {message.text}
          </li>
        ) : (
          <li key={message.id} className="flex items-start gap-s3">
            <span className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent">
              <RouteMark className="size-s4" />
            </span>
            <p className="text-chat break-words text-ink">{message.text}</p>
          </li>
        ),
      )}
      {(asked.length > 0 || blocks.length > 0 || planChanges !== undefined || undo !== undefined) && (
        <li>
          <QuestionAnswers questions={asked} blocks={blocks} planChanges={planChanges} undo={undo} />
        </li>
      )}
    </ol>
  );
}
