# Plan: Today and week views (#15, US-02)

## Context

PRD US-02: daily and weekly plans assign tasks to specific dates, start and end times in the user's time zone; the user can edit blocks directly. PRD Section 5 lists "Today and week" as the place to view dated blocks, edit schedules and report progress. DESIGN.md sets the look: list rows for Today (section 7), and a week grid where overlapping blocks sit side by side and time rows stretch so no title is clipped ("Wrap, do not clip", "Week grid stretches time").

Time blocks are created by the chat proposal flow (#13, PR #72) and edited by Jingyi's direct editing actions (#16, PR #80). This issue builds the two views. Not a TDD feature (p3-work-split.md): the layout rules are pure functions in the domain with tests; pages are checked by lint, typecheck, a build and a look at desktop and 400 px width.

Out of scope: proposing or accepting blocks (#13, chat), the editing rules themselves (#16), sending reminders (#23).

## Acceptance criteria

- **T1 Today list.** `/today` lists today's accepted and proposed task blocks and fixed commitments in start order, each with start and end time in the user's time zone (for example "9:00 – 10:30") and its title (the task title, or the commitment's title, or "Busy"). An item that crosses midnight shows on both days with its real times.
- **T2 Kinds look different without relying on color.** Task blocks use the accent soft fill, fixed commitments the neutral fill with the word "Busy" or their title and a "Fixed" label, proposed blocks the blue suggestion fill with a "Proposed" label (DESIGN.md color meanings).
- **T3 Week grid.** `/week` shows seven days starting Monday of the current local week, with "Previous week" and "Next week" links (`?week=YYYY-MM-DD`). Items that overlap on a day sit side by side in lanes; a lane is reused once its earlier item ends.
- **T4 No clipping.** Titles wrap; the grid's time rows grow so the longest title in that time range fits, in every day column, and days stay aligned (DESIGN.md "Week grid stretches time").
- **T5 Narrow screens.** At 400 px the week shows as seven day lists, the same rows as Today, instead of the grid.
- **T6 Empty and now.** A day with nothing says so. Today marks the current time with the accent "now" line between rows.
- **T7 Edit.** Each accepted task block on Today and Week has Move (new date and start time in the user's time zone, same length) and Remove, calling Jingyi's `moveBlockAction` and `removeBlockAction` (#80) with the block's version; the page shows the change with an Undo button (`undoLastEditAction`) or the conflict sentence the action returns. Proposed blocks are answered in chat and fixed commitments are not blocks, so neither has Edit. Date math in `src/domain/schedule/move-block.ts`; the controls in `block-editor.tsx` and `edit-status.tsx`.
- **T8 Safe reads.** Data comes only through `getCurrentUser()`; no user id from the URL. The `week` query is validated as a date and falls back to the current week.

## Design

- `src/domain/schedule/` (pure, Temporal from `temporal-polyfill`, tests next to it):
  - `day-items.ts`: `itemsForDay(items, date, timeZone)` returns the items that touch a local date, clipped to that day, sorted by start then end, with local "HH:MM" labels.
  - `lanes.ts`: `assignLanes(items)` gives each item a lane index and the day's lane count, so overlapping items sit side by side and touching edges do not overlap.
  - `week-range.ts`: `weekOf(date, timeZone)` returns the seven local dates from Monday and the UTC range to load.
- `src/app/(app)/today/page.tsx` and `src/app/(app)/week/page.tsx`: server components that load blocks, commitments and tasks for the range through `getCurrentUser()` (`listOverlapping`).
- `src/components/schedule/`: `DayList` (rows, used by Today and the narrow week), `WeekGrid` (CSS grid; one column per lane per day, rows per 30 minutes with `auto` height so long titles stretch the whole row across days).

## Tests

- `day-items.test.ts`: order, labels in the user's time zone, an item crossing midnight on both days, a DST day (America/Los_Angeles, November 1 2026).
- `lanes.test.ts`: no overlap gives one lane; two overlaps give two lanes; touching edges share a lane; a lane is reused.
- `week-range.test.ts`: Monday start from any weekday, a week across a DST change.

## Verification

`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`; then a look on production after merge at desktop and 400 px width (previews are behind Vercel login).
