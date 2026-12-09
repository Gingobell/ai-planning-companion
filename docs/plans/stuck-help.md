# Plan: Help when the user feels stuck (#19)

## Context

PRD US-03: "When a user feels stuck, the assistant asks about the difficulty and suggests a smaller action or a different arrangement." PRD Section 6 ("Tasks and progress"): partial work stays in progress unless the user reports a blocker. PRD Section 6 ("Preferences and context"): the assistant's own suggestions are never treated as user facts.

Issue #19 acceptance criteria:
1. When the user says they are stuck, the assistant asks about the difficulty before suggesting anything.
2. A suggestion is a smaller step or a different arrangement, proposed and not applied until the user accepts it.
3. A task is marked blocked only when the user reports a blocker.

This branch starts from `feat/goal-steps` (#18), because the smaller step is saved the same way as a step for a goal: a task with acceptance `proposed` that waits on the Goals page (#81). The pull request is based on `feat/goal-steps` and moves to `main` after #18 merges.

Not a TDD-list feature (p3-work-split.md): tests are written before the implementation and committed first, without red/green labels.

## Acceptance criteria (testable)

- **H1 Ask first.** A message saying the user is stuck on one of their open tasks saves one `difficulty` question for that task before the reply, and no suggestion. The task's status does not change. An open difficulty question for the same task is not asked again, and a retry of the same message saves nothing twice.
- **H2 A smaller step, proposed.** An answer that explains the difficulty marks the question answered. When the model suggests a smaller step, it is saved as a task with `acceptance: "proposed"`, `parentTaskId` set to the stuck task, the stuck task's goal and category, no deadline, and an estimate only as the assistant's own. It gets no question and no time block.
- **H3 Blocked only on a blocker.** Only an answer that reports a blocker (something outside the user's control, such as waiting on another person) marks the task blocked, through the progress rules (`applyProgressReport`), and saves a `blocker` progress report. A completed or canceled task is not changed. Saying "I'm stuck" alone changes no status.
- **H4 What the model sees.** The model gets a numbered list of open tasks: accepted, not completed or canceled, at most 30, titles only. A stuck entry or answer that points at no listed task or question is dropped.
- **H5 Wording.** The difficulty question asks only what makes the task hard. The smaller step is a suggestion with "my estimate" that the user can accept or reject on the Goals page. A task marked blocked is named in the reply with where to change it.

## Design

- `src/domain/records.ts`: `OpenQuestionTopic` gains `"difficulty"`. `open_questions.topic` is a text column, so there is no migration.
- `src/server/chat/capture-schema.ts`: the extraction gains optional `stuck: { taskIndex }[]`. Answers gain the reply `explained` with optional `smallerStep: { title, minutes? }` and `blocker: { note }`. `capturePrompt` adds the "Open tasks" list. The system prompt says to give no advice in the message that says the user is stuck.
- `src/domain/clarification/difficulty-question.ts` (new, pure): `listedTasks(tasks)` picks the open tasks the model sees; `difficultyQuestions(stuck, context)` builds one question per stuck task with the id `${messageId}:difficulty:${n}`, so the same task can be asked about again after an earlier question was answered; `applyDifficultyAnswers(answers, context)` returns the answered questions, the proposed smaller steps (id `${questionId}:step`), the blocked tasks and their reports (id `${questionId}:report`).
- `src/domain/capture/goal-steps.ts`: `proposedStep` builds a proposed task for both #18 and #19, so the fields stay the same.
- `src/server/chat/capture-message.ts`: the open tasks are read before extraction and passed to the prompt. Answers are applied like the other topics. A blocker report is saved before its task, as on the Goals page. Difficulty questions are asked before condition questions and count toward the questions one reply may ask. A message's own records are only those with ids `<message>:<kind>:<n>`, so a smaller step made later from one of its questions is not counted as one of its tasks.
- `src/server/chat/reply-schema.ts`: `ReplyQuestion` gains `{ topic: "difficulty"; task }`; `ReplyFacts.difficultyAnswers?: { task; smallerStep?: { title; estimate? }; blocked?: true }[]`, one entry per answered difficulty question, so the reply can thank the user even when there is no step and no blocker. `templateReply` words both.
- `src/components/chat/question-answers.tsx`: a difficulty question has no buttons of its own; "Type my own answer" focuses the composer.

## Tests

- `src/domain/clarification/difficulty-question.test.ts`: H1, H2, H3 and H4 rules.
- `src/server/chat/capture-message.test.ts`: H1 to H5 through `captureMessage` and `templateReply`.

## Out of scope

A different arrangement as an action (such as moving a block): AC2 says "or", so this issue proposes a smaller step; moving a block can later use the confirmation list from #93. A Retry button and the open-question card (#22, #24).

## Risks

#93 also adds an open-task list to the extraction prompt. Whichever merges second combines them into one list.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`. On the preview with Gemini: "I'm stuck on my resume" gets only a question about the difficulty; "I don't know where to start" then gets a smaller step; "I'm waiting on my advisor's feedback" marks the task blocked.
