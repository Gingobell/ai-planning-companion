# Mac companion manual check (#39)

Checked by Sihui on her MacBook Air (macOS 15, Electron 45.6.1), 2026-12-05, with `cd desktop && npm start` against production.

| Step | Criterion | Result |
| --- | --- | --- |
| Window opens with the web sign-in page | M2 | Pass |
| Sign in, then the chat page loads | M2 | Pass |
| Clicking another app hides the window | M3 | Pass |
| `Cmd+Shift+Space` from VS Code brings it back | M1 | Pass |
| Unsent text stays after `Esc` and reopening | M3 | Pass |
| Quit from the menu bar icon, `npm start` again, no new sign-in | M2, M4 | Pass |

Found during the check: the menu bar icon was too large (the system image is not menu bar size). Fixed by resizing it to 16 points; checked again after a restart.

Automated: `cd desktop && npm run typecheck && npm test`, 9 tests passed (shortcut action, `APC_URL` rules, same-origin check).
