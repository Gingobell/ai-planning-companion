# Plan: Learn preferences in chat and use them in later plans (#20, #21)

Approved by Gin on 2026-12-04.

## Context

PRD US-05 and Section 6 ("Preferences and context"): before changing future plans the assistant checks whether a condition is temporary or recurring; an inferred habit becomes a standing preference only after the user confirms it; temporary conditions expire at the end of their stated period; confirmed preferences are used across sessions; a corrected or removed preference is never restored from older conversations; preferences never override fixed commitments or deadlines.

What exists: Sihui's preference rules in `src/domain/preferences/` (#36: `statePreference`, `suggestPreference`, `confirmPreference`, `preferredWindowFor`, `activeContexts`), the preferences page (#38), and from #14 (#85) `nextSchedulingSteps` accepts `preferredWindows` and explains a preferred window that cannot be met. Chat neither learns preferences nor passes any to scheduling yet.

Issue #20 acceptance criteria:
1. An inferred pattern is saved as tentative and never used as a fact until confirmed.
2. The assistant asks whether a condition is temporary or recurring before changing future plans.
3. A temporary condition is saved with its end time; a recurring one becomes a confirmed preference only after the user says so.
4. Preference state changes go through the preference rules.

Issue #21 acceptance criteria:
1. After the user confirms evening interview practice, the next relevant proposal is in an available evening slot.
2. If no evening slot fits before the deadline, the assistant explains the conflict and proposes alternatives.
3. A corrected or removed preference is not used in any later plan, even if older messages mention it.
4. Preferences never override fixed commitments or deadlines.

Decisions (Gin, 2026-12-04):
- The model picks which confirmed preference applies to each new task during capture; the app checks the pick and saves the preference's scope on the task.
- A condition such as "I slept badly" gets one question with a concrete proposal: "Just today" saves a temporary context; "From now on: <proposal>" is the user's confirmation of that preference; the user may also type an answer.
- A temporary context is saved with its end time only; it does not change today's plan.
- This branch starts from `feat/explain-conflicts` (#85). One pull request closes #20 and #21; its base is `feat/explain-conflicts` until #85 merges, then `main`.

Not a TDD-list feature (p3-work-split.md), but it follows red/green cycles with evidence, as #13, #14 and #16 did.

## Acceptance criteria (testable)

- **L1 Condition answers through the rules.** Answering a condition question "temporary" saves a `TemporaryContext` from now to its end (the end of the user's local day unless the user named a period) and no preference. Answering "recurring" saves the proposed preference through `suggestPreference` then `confirmPreference` (confirmed, source `confirmed-inference`). A proposal matching a corrected or removed preference is rejected and nothing is saved. Without an answer nothing changes. (#20 AC1, AC3, AC4)
- **L2 Ask before changing plans.** A message describing a condition creates one open `condition` question with the model's proposal and changes no preference, context, task or block. A preference the user states plainly ("I do interview practice best in the evening") is saved at once through `statePreference` (confirmed, `user-stated`); one that equals an open preference is not saved twice. Condition questions count toward the two questions per reply. (#20 AC2)
- **L3 Buttons and typed answers.** "Just today" and "From now on" buttons send an exact choice with no extraction call; a typed answer is read by the model as `temporary` or `recurring` (with an optional end date for a temporary one) and goes through L1. The question is then answered and the reply says what was saved, or that a removed preference was not brought back. (#20 AC3)
- **U1 Matched preference is used.** The capture prompt lists the user's confirmed preferences; a new task the model links to one gets that preference's scope (an index outside the list is ignored). Its proposal is inside the preferred window when a slot there fits before the deadline. A confirmed preference with scope "all" applies to tasks with no scope. (#21 AC1)
- **U2 Unmet preference is explained.** When no slot in the preferred window fits before the deadline, the proposal (full or shorter) carries the #14 "preference not met" facts and the alternatives; the deadline is unchanged. (#21 AC2)
- **U3 Only confirmed preferences.** Windows come from saved preferences read at scheduling time, never from messages: a corrected, removed or tentative preference gives no window, even when an older message mentions it, and "Another time" uses the same windows. (#21 AC3)
- **U4 Never over commitments or deadlines.** A preferred slot taken by a fixed commitment or lying after the deadline is not proposed. (#21 AC4)

## Design

**Records** (`src/domain/records.ts`, Jingyi) and one migration:
- `Task.preferenceScope?: string`: the scope of the confirmed preference that applies to this task.
- `OpenQuestionTopic` gains `"condition"`. `OpenQuestion` gains `condition?: string` (the condition in the user's words), `conditionEndsAt?: string` (instant a temporary answer would end) and `proposedPreference?: { description; scope; preferredWindow? }`.
- Postgres: `tasks.preference_scope`, `open_questions.condition`, `open_questions.condition_ends_at`, `open_questions.proposed_preference` (jsonb), all nullable; row mappers and the shared repository contract suite round-trip them. The in-memory store needs no change.

**Domain, pure:**
- `src/domain/clarification/condition-question.ts`: `conditionQuestions(...)` builds questions from extracted conditions (ids from the message, so a retry saves nothing twice); `applyConditionAnswers(answers, { questions, preferences, userId, now })` returns answered questions, temporary contexts, confirmed preferences and rejected proposals, calling only Sihui's rules for preference state.
- `src/domain/capture/plan-capture.ts`: items may carry `preferenceIndex`; with the listed scopes, a valid index sets `preferenceScope`.
- `src/domain/scheduling/preferred-windows.ts`: `preferredWindowsFor(tasks, preferences)` maps each task to `preferredWindowFor(preferences, task.preferenceScope ?? "all")`, so only confirmed preferences count.

**Chat** (`src/server/chat/`):
- `capture-schema.ts`: `items[].preferenceIndex`, top-level `preferences` (stated) and `conditions` (with a required proposal and an optional end date), answer replies `temporary` and `recurring` with `endsOn`; the prompt lists confirmed preferences and condition questions.
- `capture-message.ts`: saves stated preferences, contexts and condition answers; asks condition questions within the question limit; passes `preferredWindowsFor(...)` to `nextSchedulingSteps` on every path, including "Another time".
- `reply-schema.ts`: facts `preferencesSaved`, `contextsSaved`, `preferencesNotSaved` and the `condition` question; the system prompt and the template reply word them from facts only.
- `action-input.ts`: the question choice also accepts `temporary` and `recurring`.

**UI** (`src/components/chat/question-answers.tsx`): a condition question shows "Just today" and "From now on: <proposal>" plus "Type my own answer". DESIGN.md controls only, checked at desktop and 400 px.

No change to Sihui's files.

## Test map and cycles (evidence in `docs/evidence/20-preferences-chat/log.txt` via `scripts/tdd-log.sh`)

| Cycle | Criterion | Red tests |
| --- | --- | --- |
| 1 | L1 | `condition-question.test.ts`: temporary saves a context to the end of the local day or the named period; recurring confirms the proposal through the rules; a removed or corrected match is rejected; no answer changes nothing |
| 2 | L2 | `capture-message.test.ts`: a condition creates one question and nothing else; a stated preference is saved confirmed; a duplicate is not saved twice; the question limit holds |
| 3 | L3 | `capture-message.test.ts`: both buttons and a typed answer save what L1 says, answer the question and state it in the reply |
| 4 | U1 | `plan-capture.test.ts`, `preferred-windows.test.ts`, `capture-message.test.ts`: a linked task gets the scope and an evening proposal; an "all" preference applies to tasks with no scope |
| 5 | U2 | `capture-message.test.ts`: a full evening gives a proposal with preference-not-met facts and alternatives; the deadline is unchanged |
| 6 | U3 | `preferred-windows.test.ts`, `capture-message.test.ts`: corrected, removed and tentative preferences give no window, even with an older message naming them; Another time keeps the window |
| 7 | U4 | `capture-message.test.ts`: an evening commitment or a deadline before the evening keeps the proposal outside them |

The data fields land first in one `chore` commit without logic. A refactor follows a cycle only when worth it. U4 may pass on its first run, since `recommendTimeBlock` already guarantees it; it is then logged as not a red step.

## Steps (this worktree's branch `feat/preferences-in-chat`)

1. Commit this plan.
2. Records, Postgres schema, migration and contract round-trip (`chore`).
3. Cycles 1 to 7 with evidence.
4. Condition question buttons (lint, typecheck, browser look).
5. Rule files: CLAUDE.md layout and current phase; the README chat paragraph.
6. `security-reviewer` on the branch diff; record it and fix or explain each finding.
7. `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
8. Show Gin the file list, commits and PR text; push and open the PR only after her OK.

## Limits

- Preferences come only from what the user says in a message, not from patterns in history.
- Tasks captured before a preference was confirmed are not matched again.
- A temporary context does not change today's plan.
- A preference without a time window is saved but not used by scheduling.

## Verification

All checks above pass locally and CI is green. On the preview, signed in: say "I do interview practice best in the evening, 18:00 to 21:00", then add "practice a mock interview, 1 hour, due Friday"; the proposal is in the evening. Fill the evenings with commitments and add another; the reply explains the unmet preference. Say "I slept badly today"; the question offers both buttons, and each saves what L1 says (check the preferences page). Remove the preference on the preferences page; a new interview task is no longer placed by it.
