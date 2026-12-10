"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  answerBlock,
  answerPlanChanges,
  answerQuestion,
  sendMessage,
  type SendMessageResult,
} from "@/server/chat/actions";
import { undoLastEditAction } from "@/server/editing/actions";

export interface AskedQuestion {
  id: string;
  topic: "deadline" | "effort" | "availability" | "condition" | "difficulty";
  taskTitle: string;
  // A suggestion waiting for Accept, as the user reads it: a target date or an effort estimate.
  proposed?: string;
  // Likely answers the assistant offered (working hours).
  options?: string[];
  // Condition questions: the preference to plan by from now on, such as "Focused work in the afternoon, 13:00 to 17:00".
  proposal?: string;
}

// A time block the assistant proposed; `start` identifies the slot the user is deciding on.
export interface ProposedBlock {
  id: string;
  start: string;
  taskTitle: string;
  when: string;
  // Set when the whole task does not fit before its deadline, such as "1 hour of 2 hours".
  shorterSession?: string;
}

// Changes to the saved plan made in chat that wait for Apply changes (#17), each as the user reads it.
export interface ProposedPlanChanges {
  id: string;
  items: string[];
}

const focusComposer = () => document.getElementById("composer")?.focus();

const PRIMARY =
  "inline-flex h-control-md items-center justify-center self-center rounded-md bg-accent px-pad-md text-control leading-none font-semibold text-on-accent shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60";
const SECONDARY =
  "inline-flex h-control-md items-center justify-center self-center rounded-md bg-surface px-pad-md text-control leading-none font-semibold text-ink-2 shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60";

interface Decision {
  key: string;
  label: "Suggestion" | "Estimate";
  heading: string;
  value: string;
  accept: (messageId: string) => Promise<SendMessageResult>;
  // The decline button names what it asks for instead (#108).
  anotherLabel: "Another date" | "Another estimate" | "Another time";
  another: (messageId: string) => Promise<SendMessageResult>;
}

interface Option {
  label: string;
  pick: () => void;
}

// Answers at the end of the chat (DESIGN.md section 10): first for the latest reply, then for questions left
// open from earlier replies or days (#22). Proposals that change the plan are decision cards with Accept and
// Another date, Another estimate or Another time: a target date, an effort estimate (labeled Estimate) and a
// time block. Other questions list
// likely answers, numbered across both groups, ending with "Type my own answer". Typing always works too.
export function QuestionAnswers({
  questions,
  earlier = [],
  blocks = [],
  planChanges,
  undo: undoState,
}: {
  questions: AskedQuestion[];
  // Open questions an earlier reply or day asked, shown under "Still waiting for your answer".
  earlier?: AskedQuestion[];
  blocks?: ProposedBlock[];
  planChanges?: ProposedPlanChanges;
  // The reply made a change at once, which the user can undo (PRD Section 6 "Plan changes"), or already did.
  undo?: "available" | "done";
}) {
  const [error, setError] = useState<string | null>(null);
  // The action that failed, which Try again reruns with the same message id (#24).
  const [failed, setFailed] = useState<{ key: string; send: (messageId: string) => Promise<SendMessageResult> } | null>(
    null,
  );
  const [undone, setUndone] = useState(false);
  const [pending, startTransition] = useTransition();
  // One message id per answer, kept until it succeeds, so a retry saves nothing twice (PRD Section 7).
  // A Map kept in state rather than a ref, so handlers built during render may use it (react-hooks/refs).
  const [ids] = useState(() => new Map<string, string>());

  function run(key: string, send: (messageId: string) => Promise<SendMessageResult>) {
    if (pending) return;
    const messageId = ids.get(key) ?? crypto.randomUUID();
    ids.set(key, messageId);
    startTransition(async () => {
      const result = await send(messageId);
      if (result.status === "saved") {
        ids.delete(key);
        setError(null);
        setFailed(null);
      } else {
        setError(result.error);
        setFailed({ key, send });
      }
    });
  }

  const questionDecision = (question: AskedQuestion & { proposed: string }): Decision => {
    const anotherLabel = question.topic === "effort" ? "Another estimate" : "Another date";
    return {
      key: question.id,
      label: question.topic === "effort" ? "Estimate" : "Suggestion",
      heading:
        question.topic === "effort"
          ? `Time needed for “${question.taskTitle}”`
          : `Target date for “${question.taskTitle}”`,
      value: question.proposed,
      accept: (messageId) =>
        answerQuestion({ label: `Accept ${question.proposed}`, messageId, questionId: question.id, reply: "agrees" }),
      anotherLabel,
      another: (messageId) =>
        answerQuestion({ label: anotherLabel, messageId, questionId: question.id, reply: "declines" }),
    };
  };
  const questionDecisions = (asked: AskedQuestion[]) =>
    asked.flatMap((question) =>
      question.proposed === undefined ? [] : [questionDecision({ ...question, proposed: question.proposed })],
    );
  const decisions: Decision[] = [
    ...questionDecisions(questions),
    ...blocks.map((block): Decision => ({
      key: block.id,
      label: "Suggestion",
      heading:
        block.shorterSession === undefined
          ? `Time block for “${block.taskTitle}”`
          : `Shorter session for “${block.taskTitle}”, ${block.shorterSession}`,
      value: block.when,
      accept: (messageId) =>
        answerBlock({
          label: `Accept ${block.when}`,
          messageId,
          blockId: block.id,
          start: block.start,
          reply: "accept",
        }),
      anotherLabel: "Another time",
      another: (messageId) =>
        answerBlock({ label: "Another time", messageId, blockId: block.id, start: block.start, reply: "another-time" }),
    })),
  ];

  // Undo is not a chat message: it calls the same action as Undo on the Today and Week pages.
  function undo() {
    if (pending) return;
    startTransition(async () => {
      const result = await undoLastEditAction();
      if (result.status === "saved") {
        setUndone(true);
        setError(null);
        setFailed(null);
      } else {
        setError(result.error);
        // No Try again: undo reverts whatever edit is latest when pressed, which may no longer be this reply's
        // (security review). The Undo button stays for the user to press again.
        setFailed(null);
      }
    });
  }

  const answerChanges = (list: ProposedPlanChanges, label: string, reply: "confirm" | "decline") =>
    run(`${list.id}:${reply}`, (messageId) => answerPlanChanges({ label, messageId, proposalId: list.id, reply }));

  const say = (key: string, text: string) => () => run(key, (messageId) => sendMessage({ text, messageId }));
  const optionsFor = (asked: AskedQuestion[]): Option[] =>
    asked
      .filter((question) => question.proposed === undefined)
      .flatMap((question): Option[] => {
        switch (question.topic) {
          case "deadline":
            return [
              {
                label: `"${question.taskTitle}" has no fixed date, suggest a target`,
                pick: say(
                  `${question.id}:no-deadline`,
                  `"${question.taskTitle}" has no fixed date. Please suggest a target.`,
                ),
              },
            ];
          case "effort":
            return [
              {
                label: `Not sure how long "${question.taskTitle}" takes, estimate it`,
                pick: say(
                  `${question.id}:not-sure`,
                  `I am not sure how long "${question.taskTitle}" takes. Please estimate it.`,
                ),
              },
            ];
          case "availability":
            return (question.options ?? []).map((option) => ({
              label: option,
              pick: say(`${question.id}:${option}`, option),
            }));
          // Exact answers, so the model is not asked to read them; nothing changes until one is picked (PRD US-05).
          case "condition":
            return [
              {
                label: "Just today",
                pick: () =>
                  run(`${question.id}:temporary`, (messageId) =>
                    answerQuestion({ label: "Just today", messageId, questionId: question.id, reply: "temporary" }),
                  ),
              },
              ...(question.proposal === undefined
                ? []
                : [
                    {
                      label: `From now on: ${question.proposal}`,
                      pick: () =>
                        run(`${question.id}:recurring`, (messageId) =>
                          answerQuestion({
                            label: `From now on: ${question.proposal}`,
                            messageId,
                            questionId: question.id,
                            reply: "recurring",
                          }),
                        ),
                    },
                  ]),
            ];
          // The user says in their own words what makes the task hard, so only "Type my own answer" is offered (#19).
          case "difficulty":
            return [];
        }
      });
  // "Type my own answer" closes the numbered list of whichever group lists answers last.
  const typeOwn: Option = { label: "Type my own answer", pick: focusComposer };
  // A group with a question the user answers in words, such as a difficulty question with no buttons, offers it.
  const answeredInWords = (asked: AskedQuestion[]) => asked.some((question) => question.proposed === undefined);
  const latestOptions = optionsFor(questions);
  const earlierOptions = optionsFor(earlier);
  const latestList =
    answeredInWords(questions) && !answeredInWords(earlier) ? [...latestOptions, typeOwn] : latestOptions;
  const earlierList = answeredInWords(earlier) ? [...earlierOptions, typeOwn] : earlierOptions;
  const options = [...latestList, ...earlierList];
  const earlierDecisions = questionDecisions(earlier);

  // Number keys pick an answer while the composer is not focused.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]") || event.metaKey || event.ctrlKey || event.altKey)
        return;
      const option = optionsRef.current[Number(event.key) - 1];
      if (option === undefined) return;
      event.preventDefault();
      option.pick();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const decisionCard = (decision: Decision) => (
    <section
      key={decision.key}
      aria-label={decision.heading}
      className="flex flex-col gap-s3 rounded-lg border border-accent-line bg-surface p-s4"
    >
      <div className="flex flex-wrap items-center gap-s2">
        <span
          className={`inline-flex h-control-xs items-center self-center rounded-pill px-pad-xs text-xs leading-none font-semibold ${
            decision.label === "Estimate" ? "bg-amber-soft text-amber" : "bg-blue-soft text-blue"
          }`}
        >
          {decision.label}
        </span>
        <span className="min-w-0 text-sm break-words text-muted">{decision.heading}</span>
      </div>
      <p className="text-xl font-medium tabular-nums text-ink">{decision.value}</p>
      <div className="flex flex-wrap items-center gap-s2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(`${decision.key}:accept`, decision.accept)}
          className={PRIMARY}
        >
          Accept
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(`${decision.key}:another`, decision.another)}
          className={SECONDARY}
        >
          {decision.anotherLabel}
        </button>
      </div>
    </section>
  );

  // One numbered list of answers; numbers continue from the group above, as the number keys do.
  const numbered = (list: Option[], offset: number) =>
    list.length > 0 && (
      <ol aria-label="Suggested answers" className="flex flex-col gap-s2">
        {list.map((option, index) => (
          <li key={option.label}>
            <button
              type="button"
              disabled={pending}
              onClick={option.pick}
              className="flex min-h-control-md w-full items-center gap-s3 rounded-md bg-surface-2 px-pad-md py-s2 text-left text-control leading-[1.35] font-semibold text-ink-2 shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60"
            >
              <kbd className="inline-flex h-control-2xs min-w-control-2xs shrink-0 items-center justify-center self-center rounded-sm bg-surface px-pad-xs text-xs leading-none font-semibold text-muted tabular-nums">
                {offset + index + 1}
              </kbd>
              <span className="min-w-0 break-words">{option.label}</span>
            </button>
          </li>
        ))}
      </ol>
    );

  return (
    <div className="flex flex-col gap-s3 pl-[calc(var(--h-sm)+var(--s3))]">
      {decisions.map(decisionCard)}
      {planChanges !== undefined && (
        <section
          aria-label="Changes to your plan"
          className="flex flex-col gap-s3 rounded-lg border border-accent-line bg-surface p-s4"
        >
          <div className="flex flex-wrap items-center gap-s2">
            <span className="inline-flex h-control-xs items-center self-center rounded-pill bg-blue-soft px-pad-xs text-xs leading-none font-semibold text-blue">
              Suggestion
            </span>
            <span className="min-w-0 text-sm break-words text-muted">Changes to your plan, not made yet</span>
          </div>
          <ul className="flex list-disc flex-col gap-s1 pl-s4 text-base break-words text-ink">
            {planChanges.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-s2">
            <button
              type="button"
              disabled={pending}
              onClick={() => answerChanges(planChanges, "Apply changes", "confirm")}
              className={PRIMARY}
            >
              Apply changes
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => answerChanges(planChanges, "Keep as is", "decline")}
              className={SECONDARY}
            >
              Keep as is
            </button>
          </div>
        </section>
      )}
      {undoState !== undefined &&
        (undone || undoState === "done" ? (
          <p className="text-sm text-muted">Undone.</p>
        ) : (
          <div>
            <button type="button" disabled={pending} onClick={undo} className={SECONDARY}>
              Undo
            </button>
          </div>
        ))}
      {numbered(latestList, 0)}
      {(earlierDecisions.length > 0 || earlierList.length > 0) && (
        <section aria-labelledby="still-waiting" className="flex flex-col gap-s3">
          <h2 id="still-waiting" className="text-sm font-semibold text-muted">
            Still waiting for your answer
          </h2>
          {earlierDecisions.map(decisionCard)}
          {numbered(earlierList, latestList.length)}
        </section>
      )}
      {pending && <p className="text-sm text-muted">Saving…</p>}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-s2 rounded-md bg-rose-soft px-pad-sm py-s2">
          <p className="min-w-0 flex-1 text-sm break-words text-rose">{error}</p>
          {failed && (
            <button type="button" disabled={pending} onClick={() => run(failed.key, failed.send)} className={SECONDARY}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
