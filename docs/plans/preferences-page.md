# Plan: Preferences and reminders page (#38, US-04, US-05)

## Context

PRD US-05 says users can view, correct or remove remembered preferences and the changes apply to later plans; US-04 says users change check-in times, pause reminders and set quiet hours, and choose which important tasks get reminders. The rules exist: preference state in `src/domain/preferences/` (#36) and reminder planning in `src/domain/reminders/` (#31). This page is where the user acts on them directly; chat (#20) uses the same rules.

Not a TDD feature (p3-work-split.md), so tests may follow the code, but every server action and every validation rule gets a test with the in-memory store (#52). Layout is checked by lint, typecheck, a build and a look at desktop and 400 px width.

Out of scope: sending reminders and notifications (#23), learning preferences in chat (#20), availability editing (asked in chat by #13).

## Acceptance criteria

- **P1 View.** The page lists confirmed preferences (description, what they apply to, preferred time) and, separately, tentative ones the assistant suggested, labeled as suggestions (blue, per DESIGN.md "Suggestion"). Corrected and removed ones are not shown.
- **P2 Confirm, decline, correct, remove.** A suggestion can be confirmed or declined; a confirmed preference can be corrected (new wording and time window) or removed. Every change goes through the #36 rules; a rejected change (for example a stale page acting on a preference already removed) shows a message and changes nothing.
- **P3 Check-ins and quiet hours.** The user adds and removes daily check-in times and sets or clears quiet hours. Times must be valid "HH:MM"; duplicates are ignored; invalid input keeps what the user typed and shows an error.
- **P4 Pause.** The user pauses reminders until a chosen date or until they resume, and resumes them.
- **P5 Chosen tasks.** Open tasks are listed with a "Remind me" switch that sets `remindersEnabled`.
- **P6 Reminders follow the settings.** After any P3 to P5 change, the server runs `planReminders` (#31) on the saved records and saves its result: new reminders are created and pending ones that no longer fit (quiet hours, pause, a task switched off) are canceled. Delivery stays in #23.
- **P7 Safe saves.** Every action reads and writes only through `getCurrentUser()`; a version conflict or a failed save shows "Not saved, please try again" and keeps the form input (PRD Section 7).
- **P8 Layout.** DESIGN.md tokens and control sizes only; list rows with hairlines (section 7); works at 400 px width; labels wrap; status never relies on color alone.

## Design

- `src/app/(app)/preferences/page.tsx` (server component) loads the user, preferences and open tasks through `getCurrentUser()` and renders three sections: Remembered preferences, Check-ins and reminders, Tasks with reminders.
- `src/domain/reminders/reminder-settings.ts`: pure validation and updates for check-in times, quiet hours and pause, returning results (`{ kind: "updated"; user } | { kind: "invalid"; reason }`).
- `src/server/preferences/actions.ts` (`"use server"`): one action per change, each validating input, calling the domain rule, saving, then replanning reminders for P3 to P5 and calling `refresh()`.
- The work of each action sits in `src/server/preferences/apply.ts`, which takes scoped repositories and `now`, so tests run it on the in-memory store without Next.js.
- Client components in `src/components/preferences/` only for forms that need pending state (`useActionState`).

## Tests

- `reminder-settings.test.ts`: valid and invalid times, duplicates, quiet hours across midnight, pause with and without an end, resume.
- `apply.test.ts` with `createMemoryStore()`: each action changes the right record; a stale version gives a conflict message; quiet hours cancel a pending check-in inside them; switching a task off cancels its pending reminder; a removed preference is not shown and cannot be confirmed again.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`; then a look on the preview, signed in, at desktop and 400 px width.
