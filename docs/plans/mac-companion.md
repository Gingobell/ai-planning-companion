# Plan: Mac companion shortcut and chat window (#39, US-06)

## Context

US-06 asks for a Mac companion that runs in the background and opens a small chat window with a keyboard shortcut, even when another app is in focus. The tech stack (CLAUDE.md) chose an Electron thin shell that loads the web chat, so the companion has no planning logic of its own and uses the same account and data as the web app. Notifications are #40 and build on this shell.

Not a TDD feature (p3-work-split.md); the small pieces with logic get unit tests, the shell is checked by hand on a Mac.

## Acceptance criteria

- **M1 Shortcut.** While the companion runs, `Cmd+Shift+Space` shows the chat window and focuses it, even when another app is in focus. Pressing it again while the window is focused hides it.
- **M2 Same account.** The window loads the web chat (`/`) from the production URL, or from `APC_URL` for a preview or local server. Sign-in uses the normal web sign-in page, and the session cookie is kept in a persistent Electron session, so the user signs in once.
- **M3 Keeps input.** Closing the window or pressing `Esc` hides it instead of quitting, and losing focus hides it too. The page is never reloaded on hide, so unsent input and the conversation stay.
- **M4 Background app.** No Dock icon; a menu bar item offers Open and Quit. `Cmd+Q` from the menu bar item quits fully (needed by #40: a quit companion shows nothing).
- **M5 Setup.** The code lives in `desktop/` with its own `package.json` and README steps (`npm install`, `npm start`), so Electron is not a dependency of the web app.

## Design

- `desktop/src/main.ts`: creates one `BrowserWindow` (about 420 x 640, inset title bar, centered on the active screen), the tray item and the global shortcut; hides instead of closing until Quit.
- `desktop/src/window-toggle.ts`: pure `shortcutAction({ visible, focused })` returning `show` or `hide`, with tests.
- `desktop/src/app-url.ts`: reads `APC_URL`, defaults to production, accepts only `https:` URLs (or `http://localhost`), with tests; `isSameOrigin` for navigation.
- Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, no preload script. Navigation and server redirects stay on the app's origin (`will-navigate`, `will-redirect`); any other `http(s)` link opens in the default browser (`shell.openExternal`).
- Tooling: TypeScript compiled with `tsc` to `desktop/dist`; Vitest for the two pure modules. The root `tsconfig.json` excludes `desktop/`, and root ESLint and Prettier ignore `desktop/dist` and `desktop/node_modules`; CI runs the desktop type check, tests and audit in the `checks` job.
- No packaging or signing for now: the companion runs from source with `npm start`. A signed `.app` is out of scope for the course demo.

## Decisions

- Shortcut `Cmd+Shift+Space`, next to Spotlight's `Cmd+Space` without clashing (confirmed by Sihui, 2026-12-04).
- The window hides when it loses focus, like Spotlight (confirmed by Sihui, 2026-12-04).

## Verification

Unit tests for the two modules; by hand on a Mac: shortcut from another app, sign in once and restart, type a message, hide and reopen and see the text still there, Quit from the menu bar. Recorded in `docs/evidence/21-mac-companion/manual-check.md`.
