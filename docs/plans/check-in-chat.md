# Plan: Check-in message in chat and answered check-ins (#23 R7, R8)

## Context

#94 delivers reminders and daily check-ins while the app is open (R1 to R6 of #23, `docs/plans/run-reminders.md`). This adds the chat side that plan left to Jingyi. PRD US-04: a check-in refers to the current plan and invites updates on progress, difficulties or changes. PRD Section 6: an unanswered check-in leaves progress unknown and leads to no follow-up messages. `Reminder.answeredAt` already exists, so there is no migration.

## Acceptance criteria

- **R7 Check-in message.** A delivered check-in adds one assistant message to today's chat that names today's accepted blocks, earliest first, with their local times, and invites an update on progress, anything that is hard, or changes to the plan. With nothing planned it says so and still invites an update. Proposed blocks, other days and canceled tasks are left out. A retry or a second tab adds nothing. A check-in from an earlier day (the app was closed all day) adds no message, since earlier chats are not continued; it stays in the Due list.
- **R8 Answered.** The user's next message that chat day, typed or a button press, marks the day's delivered check-ins answered (`answeredAt`), even if the reply then fails. Pending check-ins, ones from another day or scheduled after the message are not marked, and a later message keeps the first answer time. The reply thanks the user for the update, and the extraction prompt says an update on planned work is not a new goal or task (the preview check saved a progress reply as a new task before this rule).

## Design

- `src/server/chat/check-in.ts`: `postCheckInMessage` saves the message as `<reminder id>:message` at version 0, so a duplicate save is refused. The model words it from today's block titles and times only (`checkInSystemPrompt`, `checkInSchema`), with `templateCheckIn` when the model is unavailable or answers in the wrong shape. `postDeliveredCheckIns` posts the check-ins one delivery returned and asks for the model only when there is one. `markCheckInsAnswered` marks the answered check-ins.
- `src/server/reminders/actions.ts`: after `deliverDueReminders`, posts the delivered check-ins and refreshes the page when a message was added. `deliver.ts` is unchanged.
- `src/server/chat/capture-message.ts`: calls `markCheckInsAnswered` right after the user's message is saved.
- No UI change: the check-in shows as an assistant message. Known limit: it becomes the latest message, so buttons under an earlier reply are hidden until the open-question card (#22).

## Tests

Written before the implementation (not a TDD feature, so no red label): `src/server/chat/check-in.test.ts` (R7, R8 on the in-memory store), `src/server/reminders/actions.test.ts` (the action over PGlite posts one message, none on the next call) and a #23 R8 case in `src/server/chat/capture-message.test.ts`.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`. On the preview: set a check-in time a few minutes ahead on Preferences, keep the chat open, see one check-in message listing today's blocks, then reply.
