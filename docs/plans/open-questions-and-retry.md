# Plan: Bring back open questions (#22) and retry after a failure (#24)

Approved by Gin on 2026-12-08.

## Context

An open question must come back the next time the user opens the assistant or at the next daily check-in (PRD US-06). Until now, answer buttons showed only under the latest reply, for the questions that reply asked, so a question disappeared from view on a new day, after an unrelated message or after a check-in message. The item and the question stayed saved, and answering still marks the question answered.

A failure must be explained and offer a retry (PRD Section 7). A preview check found that a failed answer button showed nothing: the action refreshed the page, the latest message became the user's, and the buttons and the error went away with the answer area. Users were also only told to "send it again", with no Retry button.

Neither issue is one of the TDD features in [p3-work-split.md](p3-work-split.md), so they follow plan, then tests, then implementation. The branch is stacked on #93 ([chat-editing.md](chat-editing.md)), which rewrote the same chat files.

## Acceptance criteria (from issues #22 and #24, as testable statements)

- **Q1** Closing the chat before answering keeps the item and its open question. (Already true.)
- **Q2** An open question that the latest reply did not ask shows at the end of today's chat with its buttons, under "Still waiting for your answer": on a new day with no messages, after an unrelated message and after a check-in message. At most three such questions show, earliest asked first.
- **Q3** Answering the question marks it answered. (Already true; a button on an older question works through the same exact choice.)
- **R1** When an AI request or save fails, the user's input and plan stay as they were, the failure is explained where the user pressed, and a Try again button retries it.
- **R2** A retry reuses the message id, so nothing is saved twice.

Out of scope: making one capture all-or-nothing across records with a database transaction (a resend already finishes a half-saved capture), and Composer component tests, which would need new test dependencies.

## Design

- **Selection** (`src/server/chat/chat-answers.ts`): the pure function `chatAnswers` takes today's messages, the open questions, tasks, time blocks and the time zone, and returns `asked` (open questions the latest reply asked), `earlier` (the other open questions, earliest asked first, at most three) and `blocks` (proposed time blocks). It holds the mapping to what the buttons show, which moves out of `chat-thread.tsx`.
- **Thread** (`src/components/chat/chat-thread.tsx`): the answers item is always the last item of the conversation and renders whenever there is anything to answer, also when the latest message is the user's and on a new day. The plan change list and Undo stay tied to the latest reply (#17). Because the item keeps its place, React keeps the answer area's state across the page refresh, so an error, its Try again and the message ids survive a failed reply.
- **Answers** (`src/components/chat/question-answers.tsx`): a new `earlier` group under the heading "Still waiting for your answer", numbered after the latest reply's answers so number keys keep working. The last failed action is remembered, and the error box offers Try again, which reruns it with the same message id.
- **Composer** (`src/components/chat/composer.tsx`): the error box offers Try again, which sends the same text with the same id.
- No model call, no new message and no new tokens.

## Test map

1. `chat-answers.test.ts`: the latest reply's questions are `asked`; older open questions are `earlier`, earliest first, at most three; answered questions are left out; after a check-in message, after the user's own message and with no messages, open questions are `earlier`; proposed blocks show whatever the latest message is.
2. `actions.test.ts`: an answer button whose extraction fails returns the error, saves the user's message once and leaves the question open; a retry with the same id saves one reply and answers it.

The UI parts (Try again, the heading, state kept across the refresh) are checked on the preview.
