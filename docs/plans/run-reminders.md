# Plan: Run reminders and check-ins (#23, US-04)

## Context

The rules in `src/domain/reminders/` (#31) decide which reminders and check-ins exist and when, and `replanReminders` in `src/server/preferences/apply.ts` saves them after every change to settings, tasks or blocks. Nothing delivers them yet.

**Delivery decision (Sihui, December 7).** Vercel Hobby cron jobs run at most once a day, so a server job cannot fire reminders on the minute. Instead, every signed-in page (and the Mac companion window, which loads the web app) asks the server once a minute for due reminders and shows them as browser notifications. No new dependency and no Vercel setup. Reminders are delivered only while the app is open; anything due while it was closed is listed in the app when it opens again. Web Push with an outside scheduler was rejected for now: a new dependency, keys and an external timer, about twice the work before the December 13 release.

## Acceptance criteria

- **R1 Due reminders are delivered.** `deliverDueReminders` replans first, so a pause, quiet hours or a completed task set since the last plan is respected, then marks every pending reminder with `scheduledFor <= now` as delivered and returns it.
- **R2 Once only.** Each reminder is marked delivered at the version it was read. If another tab or a retry delivered it first, the save conflicts and it is not returned again.
- **R3 Late reminders stay quiet.** A reminder more than 15 minutes late (the app was closed) is delivered and listed in the app but gets no browser notification.
- **R4 Unanswered check-ins.** Delivering a check-in creates no further reminder or message, and progress stays unknown.
- **R5 Permission.** The page asks for notification permission only after a click. If permission is denied or notifications are unsupported, a line says so, and due items stay listed in the app.
- **R6 Isolation.** Delivery reads and writes only the signed-in user's records through `getCurrentUser()`.

## Design

- `src/server/reminders/deliver.ts`: `deliverDueReminders(context)` returns the due reminders with a title (the task's, or "Daily check-in"), the time and whether to notify. `actions.ts`: `deliverDueRemindersAction()`, no arguments.
- `src/components/reminders/reminder-poller.tsx`: client component in the `(app)` layout. It polls every 60 s while the tab is visible, shows notifications, keeps a small "Due" list with Dismiss, and shows the permission line.
- `src/server/reminders/throttle.ts` (#95): the action skips a check for a user within 30 seconds of the last one, so several tabs or a retry do not replan more than once per interval. It is kept in one server instance's memory, so it limits load and is not a security boundary. The poller checks again after 31 seconds when its first check is skipped. The check still reads all of the user's reminders, not only due ones (`listDue`), because the recent list and the Turn on button need delivered and upcoming reminders too.

## Waiting for Jingyi

The work split has Jingyi supply the chat function that posts a check-in message. Not built yet, so these wait for her answer:

- **R7 Check-in message.** A delivered check-in adds one assistant message to today's chat listing today's accepted blocks and inviting an update on progress, difficulties or changes; a retry adds nothing.
- **R8 Answered.** The user's next message that chat day marks the check-in answered (`answeredAt`).

Until then a check-in shows as a notification and in the Due list, linking to the chat.

## Tests

Integration tests on the in-memory store for R1 to R4 and R6: a fixed `now`, a pause added after planning, two deliveries at once, a reminder two hours late, another account's reminders. R5 is checked in the browser on the preview at desktop and 400 px.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`; browser check on the preview with the simulated-user agent.
