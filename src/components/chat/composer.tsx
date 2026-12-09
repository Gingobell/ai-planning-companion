"use client";

import { useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { submissionFor, type Submission } from "@/components/chat/submission-id";
import { sendMessage } from "@/server/chat/actions";

// The message box (DESIGN.md: composer at --h-lg, inset shadow). Text stays in the box while saving and
// after a failure; a retry of the same text reuses its message id so nothing is saved twice (PRD Section 7).
export function Composer() {
  const [text, setText] = useState("");
  // The last send that has not succeeded yet. Its id is made on send, not during render, because Next.js
  // prerenders this component and a random value there would differ per request.
  const [lastSend, setLastSend] = useState<Submission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (pending || text.trim() === "") return;
    const submission = submissionFor(lastSend, text, () => crypto.randomUUID());
    setLastSend(submission);
    startTransition(async () => {
      const result = await sendMessage({ text: submission.text, messageId: submission.id });
      if (result.status === "saved") {
        setText("");
        setLastSend(null);
        setError(null);
      } else {
        setError(result.error);
      }
    });
  }

  // Enter sends; Shift+Enter starts a new line; Enter while composing CJK text is left to the input method.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-s2">
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-s2 rounded-md bg-rose-soft px-pad-sm py-s2">
          <p className="min-w-0 flex-1 text-sm break-words text-rose">{error}</p>
          {/* Sends the text again with the same message id, so nothing is saved twice (#24). */}
          <button
            type="button"
            disabled={pending || text.trim() === ""}
            onClick={() => submit()}
            className="inline-flex h-control-md items-center justify-center self-center rounded-md bg-surface px-pad-md text-control leading-none font-semibold text-ink-2 shadow-raised active:translate-y-px active:shadow-inset disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      )}
      <div className="flex min-h-control-lg items-center gap-s2 rounded-xl bg-surface-3 px-s2 py-s1 shadow-inset">
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        <textarea
          id="composer"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={2000}
          placeholder="Tell me about a goal or task in a sentence"
          className="flex-1 resize-none bg-transparent px-pad-sm py-s2 text-chat text-ink placeholder:text-muted focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={pending || text.trim() === ""}
          className="inline-flex h-control-md shrink-0 items-center justify-center rounded-md bg-accent px-pad-md text-control leading-none font-semibold text-on-accent shadow-raised active:translate-y-px disabled:opacity-60"
        >
          {pending ? "Saving…" : "Send"}
        </button>
      </div>
    </form>
  );
}
