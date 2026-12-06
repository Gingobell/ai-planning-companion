# Mac companion

A menu bar app for macOS. `Cmd+Shift+Space` opens a small window with the web chat, even when another app is in focus. It loads the same web app, so it uses the same account and data. Plan: [docs/plans/mac-companion.md](../docs/plans/mac-companion.md).

## Setup

Needs Node 22 and macOS.

```sh
cd desktop
npm install
npm start
```

`npm start` compiles `src/` to `dist/` and starts Electron. The first time, sign in in the window; the session is kept, so later starts open the chat directly.

To use a preview or a local server instead of production:

```sh
APC_URL=http://localhost:3000 npm start
```

Only `https` URLs, or `http` on `localhost`, are accepted.

## Use

- `Cmd+Shift+Space` shows the chat; pressing it again hides it.
- `Esc`, the close button, or clicking another app hides the window. Nothing is reloaded, so unsent text stays.
- The menu bar icon has Open Chat and Quit. The app has no Dock icon.

## Checks

`npm run typecheck` and `npm test` (Vitest, for the shortcut and URL rules). CI runs both in the `checks` job.
