# Mac companion manual check (#39)

Checked by Sihui on her MacBook Air (Electron 45.6.1) with `cd desktop && npm start` against production.

## First check, 2026-12-05

| Step | Criterion | Result |
| --- | --- | --- |
| Window opens with the web sign-in page | M2 | Pass |
| Clicking another app hides the window | M3 | Pass |
| `Cmd+Shift+Space` from VS Code brings it back | M1 | Pass |
| Unsent text stays after `Esc` and reopening | M3 | Pass |
| Quit from the menu bar icon quits | M4 | Pass |

Not covered: Sihui had no account yet, so signing in and keeping the session were not checked (an earlier version of this file wrongly listed them as passed).

Found: the menu bar icon was too large (the system image is not menu bar size). Fixed by resizing it to 16 points; [menu-bar-icon.png](menu-bar-icon.png) shows it next to other menu bar icons after the fix.

## Second check, 2026-12-06 (after Jingyi's review)

| Step | Criterion | Result |
| --- | --- | --- |
| Create an account in the window, then the chat page loads | M2 | Pass |
| The red close button hides the window; `Cmd+Shift+Space` brings it back | M3 | Pass |
| `Cmd+Shift+Space` while the window is in use hides it | M1 | Pass |
| Quit, `npm start` again, the chat opens with no new sign-in | M2, M4 | Pass |

Window buttons (`titleBarStyle: "hiddenInset"`): on the sign-in page they sit in the empty space above the card ([sign-in-window.png](sign-in-window.png)); on the chat page they sit in the page margin just above the brand mark and cover no text or control. The chat screenshot is not committed because it shows the account's email.

Automated: `cd desktop && npm run typecheck && npm test`, 9 tests passed (shortcut action, `APC_URL` rules, same-origin check).
