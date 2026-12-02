# Plan: Propose a time block the user can accept in one step (#13)

Approved by Gin on 2026-11-30.

## Context

Sprint 2's first goal is the core flow end to end by December 7: capture, then clarification, then scheduling. Capture (#10) and deadline questions (#11) are live; scheduling is the missing link. `recommendTimeBlock` (`src/domain/scheduling/recommend-time-block.ts`, HW4) already finds the earliest free slot before a deadline, but nothing calls it, and two inputs it needs are missing for every real user:

- **Duration.** No task has `estimatedMinutes`: capture does not read "takes 2 hours", and the effort question is issue #18. Gin chose: after the deadline, the assistant asks how long the task takes and offers its own estimate on a card, marked as an estimate (pulls the effort question from #18 into #13); capture also reads a duration the user states.
- **Free hours.** New users have `availability: {}` (`src/server/current-user.ts`), so no slot ever fits, and no issue lets users set it. Gin chose: the first time a block is needed, the assistant asks when the user usually works and saves it to the user's availability.

PRD rules that apply: a block needs a deadline (never invented); availability and estimates are never invented (an assistant estimate is labeled and needs agreement); a proposal takes effect only when accepted (Section 6 "Plan changes"; DESIGN.md section 10 "Cards for decisions": Accept, Another time).

## Acceptance criteria (from issue #13 and the decisions above, as testable statements)

- **T1** A task with a deadline and no estimate gets an effort question after its deadline is set. An answer that states a duration saves `estimatedMinutes` with `estimateSource: "user"`; "not sure" stores the assistant's estimate as a proposal on the question; Accept saves it with `estimateSource: "assistant"`. A duration the user states in the first message is saved by capture.
- **T2** When a task has a deadline and an estimate but the user has no availability, the assistant asks once when the user usually works. Only windows the user stated are saved to `user.availability`; invalid windows (end before start, bad times) change nothing.
- **T3** A task with a deadline, an estimate and availability gets one proposed block from `recommendTimeBlock` (respecting availability, fixed commitments and existing blocks), saved as a `TimeBlock` with status `proposed` and shown as a card with the date, start and end in the user's time zone.
- **T4** Accept saves the block as `accepted` in one step, with no model call, only if its time is still free: when it has already started or a commitment or another block now overlaps it, nothing is booked, the reply says why and the next free slot is proposed (added from Sihui's #72 review). Another time removes that proposal and proposes the next free slot after it. A task without a deadline is never scheduled; when nothing fits, the reply says so and nothing is saved (alternatives are #14).
- **T5** Shared rules still hold: at most two questions or proposals per reply, never repeated, a retry of the same message saves nothing twice (ids derive from the task: `${taskId}:effort`, `${taskId}:availability`, `${taskId}:block`).

## Design

**Records** (`src/domain/records.ts`, Gin owns): `OpenQuestionTopic` widens to `"deadline" | "effort" | "availability"`; `OpenQuestion` gains `proposedMinutes?: number`. Postgres: one column `proposed_minutes integer` plus mapper and contract samples; migration via `npx drizzle-kit generate --name open_question_minutes`. Sihui's in-memory store keeps whole records, so it needs no change (noted in the PR).

**Pure rules** in `src/domain/scheduling/next-step.ts` (Temporal only, now and time zone passed in), reusing `recommendTimeBlock` and the question limit from `src/domain/clarification/deadline-questions.ts`:
- `nextSchedulingSteps({ tasks, user, blocks, commitments, questions, now })` returns, per task with a deadline, not completed or canceled and with no proposed or accepted block: ask effort, ask availability (once per user), propose a block, or explain no fit. Never a step for a task without a deadline.
- `applyEffortAnswers` and `applyAvailabilityAnswer`, the same shape as `applyDeadlineAnswers`: stated values need `statedByUser`, proposals need agreement, invalid values change nothing.
- `proposeBlock` wraps `recommendTimeBlock`; Another time passes the rejected block as busy so the next slot comes back.

**Model calls** (`src/server/chat/`): the extraction prompt lists open effort and availability questions too, and the `answers` schema gains `topic` with `minutes`, `suggestedMinutes` and weekly windows (days plus HH:MM start and end), checked by zod; capture items gain an optional `estimatedMinutes` with `statedByUser`. The reply facts gain the effort question, the availability question and the proposed block so the reply is worded by the model, with the template fallback as today.

**Flow** in `captureMessage`: after deadline answers, apply effort and availability answers, save them, then compute the next steps, save new questions and proposed blocks, phrase the reply, save the reply last (unchanged ordering rule). `answerQuestion` gains block choices (`accept-block`, `another-time`) that need no extraction call.

**UI** (`src/components/chat/question-answers.tsx`, DESIGN.md sections 6, 7, 10): the effort estimate and the block are decision cards (Estimate label for the estimate, date in `text-xl`, Accept / Another time); the availability question lists the likely answers the model offers plus "Type my own answer". Checked at desktop and 400 px.

## Steps (branch `feat/time-block-proposal`)

1. Record and schema change, migration, contract samples (setup commit).
2. TDD cycles, red then green, evidence in `docs/evidence/13-scheduling/log.txt` via `scripts/tdd-log.sh`: T1 effort rules, T2 availability rules, T3 next steps and block proposal, T4 accept and Another time, T5 limits and retries in `captureMessage` with the fake model and PGlite.
3. UI cards and the `answerQuestion` choices.
4. Rule files: CLAUDE.md layout and current phase, README chat description, PRD only if a story changes; close #13 and note in #18 that the effort question moved to #13.

## Verification

- `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`; the preview deploy runs the migration.
- On the preview, signed in: a task with a deadline gets an effort question; "not sure" gives an estimate card; Accept leads to the free-hours question; "weekdays 9 to 5" leads to a block card with a date, start and end; Accept saves it; Another time on a new proposal offers a later slot; a task without a deadline gets no block; 400 px layout.
