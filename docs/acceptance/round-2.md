# Acceptance round 2 (#35)

- **Date:** December 13, 2026, 22:39 to 23:47 Pacific.
- **Target:** production, https://ai-planning-companion.vercel.app, at main `f8665a9`, which includes the round 1 fixes #103 and #111 to #118. The human approved running on production.
- **Who ran it:** the `simulated-user` sub-agent through Playwright MCP, with two fresh accounts. No credentials were written down. Screenshots are in the git-ignored `.playwright-mcp/`.
- **Scenarios:** [scenarios.md](scenarios.md). Not run this round: E9 and M1 to M3, which are run by hand; E14, which needs a second day; and M2, deferred with #40.

## Results

14 pass, 2 fail, 0 blocked. Every failure and blocked scenario from [round 1](round-1.md) now passes.

| Scenario | Result | What was seen |
| --- | --- | --- |
| A1 Capture a task | Pass | Goals showed "Due Thu, Dec 17, 11:59 PM" before any question was answered |
| A2 Several items at once | Pass | Two goals with no deadline and editable categories; the thesis draft saved as a task due December 20 and not asked again |
| A3 Missing deadline asked first | Pass | Deadline asked first; nothing scheduled |
| A4 Accept a block in one step | Pass | One click booked it; shown on Week at once |
| A5 Daily check-in | Pass | Arrived in chat within a minute of the agreed time, listed today's blocks and asked for updates |
| A6 Report progress after a check-in | **Fail** | "I finished half of Lab 5." got "Thank you for the update."; the task stayed Not started |
| A7 Preference improves a later plan | Pass | Confirmed evening preference used after signing in again: Mon 6:00 to 7:00 PM |
| E2 Work does not fit | Pass | Commitments stated in chat were saved; no block created, the deadline unchanged, alternatives offered |
| E3 No double booking | Pass | Commitment added with the Week form; Accept over a newly blocked time was refused and a free time proposed |
| E4 Block end does not complete the task | Pass | The task kept its state after its block ended. No progress question followed, as PRD US-04 says there is no follow-up after every task by default; the scenario text asks for one and needs updating |
| E5 Correct a completion | **Fail** | After Done on Goals, "Actually I'm not done with that." in chat got "I marked Lab 5 as blocked"; Goals still showed Done. Correcting on the Goals page works |
| E6 Correct and remove a preference | Pass | Corrected and removed preferences were used as changed; the evening time never returned |
| E7 Temporary condition | Pass | No instruction text; Just today saved nothing permanent |
| E8 Undo a direct edit | Pass | Undo restored the moved block, including a block that had already started (#113) |
| E10 Reminder settings | Pass | Only the chosen task got a reminder; nothing arrived in quiet hours or while paused |
| E11 Completed task loses reminders | Pass | The reminder was removed and never delivered |
| E12 Unanswered check-in | Pass | No follow-up messages for 50 minutes; task states unchanged |
| E13 Accounts are isolated | Pass | Account B saw none of account A's data on any page; tasks have no URL |

## The failures

A6 and E5 have the same cause. Progress stated in chat is not saved, yet the reply says it was. This breaks PRD Section 7 ("reports success only after saving"). Reporting and correcting progress on the Goals page works.

## Other findings

- The user's own effort estimate was called "my estimate" in a reply.
- A reply named the proposed block's time as the deadline.
- A Done task's block still occupies its time and shows no done marker.
- The "Now" line on Today does not move while the page stays open.
- The fixed commitment form defaults to today while Week shows another week.
- A block proposed before a preference correction can still be accepted.
- The working-hours answer buttons include two identical choices.
- On Week, each block's Edit control appears twice in the page, once in the hidden narrow list.
- Gemini replies took up to about 30 seconds.
