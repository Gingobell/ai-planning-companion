# Plan: Preference and temporary context rules (#36, US-05)

## Context

PRD US-05 and Section 6 ("Preferences and context") say: possible patterns stay tentative until the user confirms them, the assistant's own suggestions are never treated as user facts, a corrected or removed preference is never restored from older conversations, temporary conditions expire at the end of their stated period, and preferences never override fixed commitments or deadlines. The work split gives Sihui the preference state as pure functions in `src/domain/preferences/`; Jingyi's chat (#20) proposes a preference and calls these rules when the user confirms or corrects it, and saves the results.

The functions never save, never read the clock and never change `version`. They use the shared `Preference` and `TemporaryContext` types from `src/domain/records.ts`; no field changes are needed.

Out of scope: chat wording, the `/preferences` page (#38), learning patterns from history.

## Acceptance criteria

- **AC1 States change only through these functions.** A preference the user states is saved as `confirmed` with source `user-stated`. A preference the assistant infers is saved as `tentative` with source `confirmed-inference`. `confirm` moves `tentative` to `confirmed`; `decline` and `remove` move an open preference to `removed`; `correct` marks the old one `corrected` with `supersededBy` and returns a new `confirmed`, `user-stated` replacement. Confirming an already confirmed preference returns `unchanged`.
- **AC2 Suggestions are not facts.** Only `confirmed` preferences are used for planning; a `tentative` one never is, whatever its content.
- **AC3 Never restored.** A `corrected` or `removed` preference cannot be confirmed, corrected or removed again (`rejected`, reason `closed`). A new suggestion with the same scope and description as a corrected or removed one is rejected (`previously-removed`), so an old conversation cannot bring it back. A preference the user states again is allowed: that is a new user fact.
- **AC4 Temporary conditions expire.** A temporary context applies from `startsAt` (inclusive) to `endsAt` (exclusive); before or after that it is not returned as active.
- **AC5 Never over commitments or deadlines.** The preferred window chosen for a scope comes only from confirmed preferences. When it is used for scheduling and the preferred slot is taken by a fixed commitment, or only fits after the deadline, the block still avoids the commitment and ends before the deadline, and the result says the preference was not met.
- **AC6 Purity.** No function mutates its input.

## Interface

```ts
// src/domain/preferences/preference-state.ts
type NewPreference = Pick<Preference, "id" | "userId" | "description" | "scope" | "preferredWindow">;
export type PreferenceResult =
  | { kind: "updated"; preference: Preference }
  | { kind: "unchanged"; preference: Preference }
  | { kind: "rejected"; reason: "closed" | "previously-removed" };

export function statePreference(input: NewPreference): Preference;                          // confirmed, user-stated
export function suggestPreference(input: NewPreference, existing: Preference[]): PreferenceResult; // tentative
export function confirmPreference(preference: Preference): PreferenceResult;
export function declinePreference(preference: Preference): PreferenceResult;
export function removePreference(preference: Preference): PreferenceResult;
export function correctPreference(
  preference: Preference,
  replacement: NewPreference,
): { kind: "corrected"; old: Preference; replacement: Preference } | { kind: "rejected"; reason: "closed" };

// src/domain/preferences/planning-inputs.ts
export function preferencesForPlanning(preferences: Preference[], scope: string): Preference[]; // confirmed only
export function preferredWindowFor(preferences: Preference[], scope: string): LocalWindow | undefined;
export function activeContexts(contexts: TemporaryContext[], now: string): TemporaryContext[];
```

`scope` and `description` are compared trimmed and case-insensitive, so "Interview practice" and "interview practice " count as the same. A preference with scope `"all"` applies to every scope.

## TDD cycles

Following the `tdd-cycle` skill. Evidence: `docs/evidence/14-preferences/log.txt`.

| Cycle | Red tests |
| --- | --- |
| 1 AC1 | stated is confirmed and user-stated; suggested is tentative and confirmed-inference; confirm, decline, remove, correct move states as listed; confirming twice gives unchanged |
| 2 AC2 | `preferencesForPlanning` returns confirmed ones for the scope and for `"all"`, never tentative ones |
| 3 AC3 | every change on a corrected or removed preference is rejected; a suggestion matching a removed one is rejected; stating it again is allowed |
| 4 AC4 | context active at its start, not at its end, not before |
| 5 AC5 | with a confirmed evening preference and an evening commitment, `recommendTimeBlock` gets the window from `preferredWindowFor` and returns a block outside the commitment, before the deadline, with `preference: "unavailable"` |
| 6 AC6 | inputs deep-equal their copies after each function |

## Verification

`npm test`, `npm run typecheck`, `npm run lint` and `npm run format:check` pass after every green and refactor step.
