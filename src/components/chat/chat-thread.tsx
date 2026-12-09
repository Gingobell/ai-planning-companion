import { Temporal } from "temporal-polyfill";
import { RouteMark } from "@/components/app-shell/route-mark";
import { QuestionAnswers, type ProposedPlanChanges } from "@/components/chat/question-answers";
import { chatAnswers } from "@/server/chat/chat-answers";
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

  // The end of the chat offers what is still open (#22): the latest reply's questions, open questions from
  // earlier replies or days, and time blocks waiting for Accept. A plan change list and Undo belong to the
  // latest reply only (#17).
  const latest = messages.at(-1);
  // A reply's id is "<message id>:reply"; a change it made or listed is "<message id>:edit" or ":proposal" (#17).
  const replyOf = latest?.role === "assistant" ? latest.id.replace(/:reply$/u, "") : undefined;
  const [questions, tasks, timeBlocks, edit, list] = await Promise.all([
    current.repos.openQuestions.list(),
    current.repos.tasks.list(),
    current.repos.timeBlocks.list(),
    replyOf === undefined ? undefined : current.repos.planEdits.get(editId(replyOf)),
    replyOf === undefined ? undefined : current.repos.planEdits.get(proposalId(replyOf)),
  ]);
  const { asked, earlier, blocks } = chatAnswers({ messages, questions, tasks, timeBlocks, timeZone });
  // Kept after Undo, so the reply that made the change still shows it was undone.
  const undo = edit?.status === "applied" ? "available" : edit?.status === "undone" ? "done" : undefined;
  const planChanges: ProposedPlanChanges | undefined =
    list?.status === "proposed"
      ? { id: list.id, items: list.changes.flatMap((change) => describeChange(change, tasks, timeZone, "listed")) }
      : undefined;

  const hasAnswers =
    asked.length > 0 || earlier.length > 0 || blocks.length > 0 || planChanges !== undefined || undo !== undefined;
  // Always the last item, so its state (an error, Try again, message ids) survives the refresh after a failed
  // reply, when the latest message becomes the user's (#24).
  const answers = hasAnswers && (
    <QuestionAnswers questions={asked} earlier={earlier} blocks={blocks} planChanges={planChanges} undo={undo} />
  );

  if (messages.length === 0) {
    return (
      <div className="flex flex-col gap-s4">
        <p className="text-chat text-muted">Tell me about a goal or task in a sentence, and I will save it first.</p>
        {answers}
      </div>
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
      {answers && <li>{answers}</li>}
    </ol>
  );
}
