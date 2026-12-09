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
  another: (messageId: string) => Promise<SendMessageResult>;
}

// Answers under the reply that asked (DESIGN.md section 10). Proposals that change the plan are decision
// cards with Accept and Another time: a target date, an effort estimate (labeled Estimate) and a time block.
// Other questions list likely answers, numbered, ending with "Type my own answer". Typing always works too.
export function QuestionAnswers({
  questions,
  blocks = [],
  planChanges,
  undo: undoState,
}: {
  questions: AskedQuestion[];
  blocks?: ProposedBlock[];
  planChanges?: ProposedPlanChanges;
  // The reply made a change at once, which the user can undo (PRD Section 6 "Plan changes"), or already did.
  undo?: "available" | "done";
}) {
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const [pending, startTransition] = useTransition();
  // One message id per answer, kept until it succeeds, so a retry saves nothing twice (PRD Section 7).
  const ids = useRef(new Map<string, string>());

  function run(key: string, send: (messageId: string) => Promise<SendMessageResult>) {
    if (pending) return;
    const messageId = ids.current.get(key) ?? crypto.randomUUID();
    ids.current.set(key, messageId);
    startTransition(async () => {
      const result = await send(messageId);
      if (result.status === "saved") {
        ids.current.delete(key);
        setError(null);
      } else {
        setError(result.error);
      }
    });
  }

  const questionDecision = (question: AskedQuestion & { proposed: string }): Decision => ({
    key: question.id,
    label: question.topic === "effort" ? "Estimate" : "Suggestion",
    heading:
      question.topic === "effort"
        ? `Time needed for “${question.taskTitle}”`
        : `Target date for “${question.taskTitle}”`,
    value: question.proposed,
    accept: (messageId) =>
      answerQuestion({ label: `Accept ${question.proposed}`, messageId, questionId: question.id, reply: "agrees" }),
    another: (messageId) =>
      answerQuestion({ label: "Another time", messageId, questionId: question.id, reply: "declines" }),
  });
  const decisions: Decision[] = [
    ...questions.flatMap((question) =>
      question.proposed === undefined ? [] : [questionDecision({ ...question, proposed: question.proposed })],
    ),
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
      } else {
        setError(result.error);
      }
    });
  }

  const answerChanges = (list: ProposedPlanChanges, label: string, reply: "confirm" | "decline") =>
    run(`${list.id}:${reply}`, (messageId) => answerPlanChanges({ label, messageId, proposalId: list.id, reply }));

  const say = (key: string, text: string) => () => run(key, (messageId) => sendMessage({ text, messageId }));
  const openEnded = questions.filter((question) => question.proposed === undefined);
  const options = [
    ...openEnded.flatMap((question) => {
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
    }),
    ...(openEnded.length === 0 ? [] : [{ label: "Type my own answer", pick: focusComposer }]),
  ];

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

  return (
    <div className="flex flex-col gap-s3 pl-[calc(var(--h-sm)+var(--s3))]">
      {decisions.map((decision) => (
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
              Another time
            </button>
          </div>
        </section>
      ))}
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
      {options.length > 0 && (
        <ol aria-label="Suggested answers" className="flex flex-col gap-s2">
          {options.map((option, index) => (
            <li key={option.label}>
              <button
                type="button"
                disabled={pending}
                onClick={option.pick}
                className="flex min-h-control-md w-full items-center gap-s3 rounded-md bg-surface-2 px-pad-md py-s2 text-left text-control leading-[1.35] font-semibold text-ink-2 shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60"
              >
                <kbd className="inline-flex h-control-2xs min-w-control-2xs shrink-0 items-center justify-center self-center rounded-sm bg-surface px-pad-xs text-xs leading-none font-semibold text-muted tabular-nums">
                  {index + 1}
                </kbd>
                <span className="min-w-0 break-words">{option.label}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {pending && <p className="text-sm text-muted">Saving…</p>}
      {error && (
        <p role="alert" className="rounded-md bg-rose-soft px-pad-sm py-s2 text-sm text-rose">
          {error}
        </p>
      )}
    </div>
  );
}
