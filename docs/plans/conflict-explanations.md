# Plan: Explain conflicts when work does not fit before a deadline (#14)

Approved by Gin on 2026-12-04.

## Context

PRD US-02 says "If the work cannot fit before a deadline, the assistant explains the conflict and discusses alternatives instead of changing the deadline", and US-05 says the same when a confirmed preference cannot be met. #13 (merged in #72) already returns a `no-fit` step from `nextSchedulingSteps` (`src/domain/scheduling/next-steps.ts`), and the reply only says "deadline passed" or "does not fit in your working hours before its deadline". It gives no facts about why and no way forward. Preferences are not used by chat scheduling yet: `recommendTimeBlock` accepts a `preferredWindow`, but nothing passes one.

Issue #14 acceptance criteria:
1. An infeasible result is shown with its reason (deadline passed or no free slot).
2. The assistant offers alternatives, such as a shorter block or other times, and never moves the deadline on its own.
3. A preference that cannot be met is explained instead of ignored silently.

Decision (Gin, 2026-12-04): #14 builds the explanation for a preference that cannot be met. Choosing a task's preferred window from confirmed preferences in chat stays in #21, so chat passes no preference yet.

Not a TDD-list feature (p3-work-split.md), but it follows red/green cycles with evidence anyway, as with #13 and #16.

## Acceptance criteria (testable)

- **E1 Reason with facts.** A task that cannot be scheduled gets a reply naming the reason with saved facts only. Deadline passed: the deadline, as the user reads it. No free slot: the deadline, the time the task needs, and the longest free stretch in the user's working hours before the deadline (or that there is none).
- **E2 Shorter session.** When the full estimate does not fit but a free stretch of at least 30 minutes exists before the deadline, the assistant proposes the longest such stretch as a shorter session. It is a normal proposed block (card with Accept and Another time) that says how long it is and how much the task needs. Accept books it (still checked by `checkProposedBlock`). Another time proposes the next longest stretch. Under 30 minutes, no block is proposed.
- **E3 Deadline never moved.** In every no-fit path the task's deadline is unchanged, and no deadline question or suggested target is created. The other alternatives (more working hours, a new date the user sets on the Goals page, canceling) are offered as the user's choice, never applied.
- **E4 Preference not met.** When a task has a preferred window and no slot inside it fits before the deadline, the proposal (full or shorter) says the preference could not be met and why. A met preference adds nothing to the reply.
- **E5 Shared rules still hold.** Shorter proposals count toward the two questions or proposals per reply, a retry of the same message saves nothing twice, and the template reply (used when the model fails) states the same facts.

## Design

**Domain, pure** (Temporal only; now and time zone passed in):
- `src/domain/scheduling/recommend-time-block.ts`: the `no-free-slot` result gains `longestFree?: TimeInterval`. This is the longest stretch inside availability windows, from now (rounded up to the 15-minute slot) to the deadline, that overlaps no fixed commitment or existing block, with its length rounded down to 15 minutes. It is absent when there is none. Reuses `availableWindows`, `overlaps` and the zoned helpers already in the file.
- `src/domain/scheduling/next-steps.ts`:
  - New step `{ kind: "propose-shorter"; task; block; neededMinutes }` when `longestFree` is at least `MIN_SESSION_MINUTES = 30` (one constant, exported). It counts toward `limit` like `propose`, and its block uses the same `blockId(task.id)` and `proposed` status, so Accept, Another time and retries work unchanged.
  - `no-fit` with reason `no-free-slot` gains `neededMinutes` and `longestFreeMinutes` (0 when none).
  - New optional input `preferredWindows?: Partial<Record<Id, LocalWindow>>`, passed to `recommendTimeBlock`. When the result is `preference: "unavailable"`, the `propose` and `propose-shorter` steps carry `preferenceNotMet: LocalWindow`.

**Chat** (`src/server/chat/`, Gin's area):
- `reply-schema.ts`: `ReplyFacts.noFit` entries gain `due`, `needed?`, `longestFree?` and `alternatives`: a list from a fixed set (`"shorter session"`, `"more working hours"`, `"a new date you set"`, `"cancel the task"`). `blocksProposed` entries gain `shorterThan?` (the needed duration) and `preferenceNotMet?` (such as "18:00 to 21:00"). The system prompt adds: explain the conflict with the given facts, offer only the listed alternatives as the user's choice, never suggest or set a deadline.
- `capture-message.ts`: saves `propose-shorter` blocks with the other proposals and maps steps to the facts above. Template sentences are added in `templateReply`, reusing `describeDeadline`, `describeBlock` and `describeMinutes` (the same helpers `src/server/editing/explain.ts` uses, so nothing is duplicated). No preference is passed yet (#21).

**UI** (`src/components/chat/`): `chat-thread.tsx` marks a proposed block as shorter when its length is under the task's `estimatedMinutes`. The card heading in `question-answers.tsx` then reads `Shorter session for "X", 1 hour 30 minutes of 3 hours`. Same card, label and controls (DESIGN.md section 10), checked at desktop and 400 px.

No record, schema or migration change. No change to Sihui's files (`src/domain/preferences/`, pages, in-memory store).

## Test map and cycles (evidence in `docs/evidence/19-conflicts/log.txt` via `scripts/tdd-log.sh`)

| Cycle | Criterion | Red tests |
| --- | --- | --- |
| 1 | E1 | `recommend-time-block.test.ts`: `longestFree` is the longest free stretch before the deadline, skipping commitments and blocks, rounded to 15 minutes; absent when nothing is free |
| 2 | E2 | `next-steps.test.ts`: `propose-shorter` with the longest stretch when at least 30 minutes; `no-fit` with `neededMinutes` and `longestFreeMinutes` when shorter; a rejected stretch gives the next longest; counts toward the limit |
| 3 | E4 | `next-steps.test.ts`: a preferred window with no fit inside it gives `preferenceNotMet` on `propose` and `propose-shorter`; a met window gives none |
| 4 | E1, E3 | `capture-message.test.ts` (fake model, template fallback): the reply names the deadline, needed time and longest free time, or the passed deadline; the task's deadline is unchanged and no deadline question exists; the model gets `noFit` with alternatives |
| 5 | E2, E5 | `capture-message.test.ts`: a shorter session is saved as a proposed block and shown in the reply; Accept books it; Another time proposes the next stretch; a retry saves nothing twice |

A refactor commit follows a cycle only when there is something worth changing. The UI card change is checked with lint, typecheck and a browser look (not TDD).

## Steps (this worktree's branch, pushed as `feat/explain-conflicts` after Gin's OK)

1. Commit this plan to `docs/plans/conflict-explanations.md`.
2. Cycles 1 to 5, `test: ... (red)` then `feat: ... (green)`, each with evidence.
3. UI card note.
4. Rule files: CLAUDE.md layout (next steps, shorter sessions) and current phase; the README chat paragraph. PRD and DESIGN.md unchanged.
5. `security-reviewer` sub-agent on the branch diff; record it in the evidence log and fix or explain each finding.
6. `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`.
7. Show Gin the file list, commits and PR text, then push and open "Closes #14" only after her OK.

## Verification

- All checks above pass locally, and CI is green on the PR.
- On the preview deploy, signed in: set working hours of one short window, add a task due tomorrow that needs more time than is free. The reply explains the deadline, the needed time and the free time, and offers a shorter session card. Accept books it; Another time offers the next stretch. A task with a past deadline gets an explanation and no block. The deadline is unchanged on the Goals page. Check the 400 px layout.
- Limits stated in the PR: preferences reach scheduling only after #21. A booked shorter session does not yet lead to a follow-up session for the remaining time (tracking remaining work is not in scope).
