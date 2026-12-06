# Today and week browser check (#15)

Checked by Sihui on 2026-12-06 on the preview of PR #83 at commit 6f814e8, with a fresh account (America/Los_Angeles).

| Width | What was checked | Result |
| --- | --- | --- |
| Desktop (about 1500 px of content) | Week grid, seven columns, "Nothing planned." in every empty day | Pass |
| About 800 px (just above the 760 px `wide` breakpoint) | Seven columns fit; headings and empty-day notes are not cut ([week-800px-empty.png](week-800px-empty.png)) | Pass |
| Narrow (about 400 px) | Day lists instead of the grid, "Nothing planned." under each day | Pass |

T7 edit, after accepting a 2-hour block from chat for the next week:

| Step | Result |
| --- | --- |
| Edit, new date, Move | The block moved to Tue, Dec 8, 09:00 to 11:00, same length; the top line says what moved, with Undo ([week-wide-moved.png](week-wide-moved.png)) |
| Undo | The block went back to where it was |

Screenshots at desktop and narrow width are not committed because they show the account's email.
