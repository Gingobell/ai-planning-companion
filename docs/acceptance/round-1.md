# Acceptance round 1 (#35)

- **Date:** December 8, 2026, about 12:35 to 14:10 Pacific.
- **Target:** production, https://ai-planning-companion.vercel.app, at main after #81 and #94. Production was used instead of a preview because every merged feature is there, while each preview holds only its own PR. The human approved it.
- **Who ran it:** the `simulated-user` sub-agent through Playwright MCP, with two fresh accounts. No credentials were written down; screenshots are in the git-ignored `.playwright-mcp/`.
- **Scenarios:** [scenarios.md](scenarios.md). Not run this round: A5, A6, E4 and E12 (check-ins in chat, #99, were not merged), E9 and M1 to M3 (run by hand), and E14 (needs a second day).

## Results

6 pass, 5 fail, 4 blocked.

| Scenario | Result | What was seen | Follow-up |
| --- | --- | --- | --- |
| A1 Capture a task | Fail | Saved before any question, but the Goals page showed no deadline or external marker | Fixed in #103 |
| A2 Several items at once | Fail | Three items saved with categories, but no deadline shown, categories not editable, the stated December 20 was asked again, and the thesis draft became a goal | Page: #103. Capture: #105 |
| A3 Missing deadline asked first | Pass | Deadline asked first, nothing scheduled | |
| A4 Accept a block in one step | Pass | One click booked it; it showed on Today at once | |
| A7 Preference improves a later plan | Fail, to rerun | The evening preference was saved and kept after signing in again, but the plan was 14:45. The test account's working hours ended at 18:00, so no evening time existed | Rerun without working hours |
| E1 Deadline never invented | Pass | A target date was suggested with Accept; nothing scheduled | |
| E2 Work does not fit | Blocked | Fixed commitments cannot be entered | #104 |
| E3 No double booking | Fail | A commitment stated in chat got "Noted." and was not saved | #104 |
| E5 Correct a completion | Pass | Done, then corrected to In progress on the Goals page; kept after reload | |
| E6 Correct and remove a preference | Pass | Corrected to mornings, then removed; the evening preference never returned | |
| E7 Temporary condition | Fail | Data correct, but the question showed the model's instruction text | #106 |
| E8 Undo a direct edit | Pass | Moved on Week, Undo restored it | Side finding: #107 |
| E10 Reminder settings | Blocked | All settings saved and shown in words; delivery could not be observed in a few minutes | Rerun in round 2 with #99 |
| E11 Completed task loses reminders | Blocked | The task left the reminder list when done; delivery cannot be seen in the app | Rerun in round 2 |
| E13 Accounts are isolated | Blocked in part | Account B saw none of account A's data on any page. Tasks have no URL, so the direct request step does not apply | |

## Other findings

- Undo refused after moving a block that had already started: #107.
- Working hours asked again, a wrong button label on the estimate card, and request wording in a task title: #108.
- Pending question cards disappeared after a new message: covered by #101 (open questions stay in view).
- The Pause "Until" field dropped a typed date and time. It is a browser date picker, so a user cannot type a time; not filed.
- The model was unavailable twice and replies took 20 to 60 seconds (Gemini free tier).

## Next round

Release week, after #93, #96, #99 and #101 merge: rerun the failures and blocked scenarios, plus A5, A6, E4, E12 and E14, and run E9 and M1 to M3 by hand.
