# Plan: Playwright MCP and the simulated-user tester (#42)

## Context

The work split gives Sihui the Playwright MCP server in a shared `.mcp.json` and a simulated-user sub-agent that runs the acceptance scenarios (`docs/acceptance/scenarios.md`, #35) against the deployed app and reports pass or fail. The first acceptance round runs on a preview deploy on December 7 to 8, so this must work before then. It also covers checks no partner can do by hand at the moment, such as looking at a page at 400 px width.

Course requirements met: "at least 1 MCP server, shared `.mcp.json`, real workflow evidence" and "at least 1 agent option (custom sub-agents in `.claude/agents/`) with real usage" (p3-requirements.md).

## Acceptance criteria

- **M1 Shared server.** `.mcp.json` configures `@playwright/mcp`, pinned to one version, in an isolated browser profile (nothing kept between runs), so both partners get the same tools after approving the project server once.
- **M2 Sub-agent.** `.claude/agents/simulated-user.md` defines a tester that, given scenario ids and a preview URL, plays each scenario as a user in the browser and reports one line per scenario: pass, fail (with what it saw against the expected result) or blocked (the feature is not built yet), plus screenshots for failures.
- **M3 Safe test accounts.** The tester signs up a new account for each run on a preview deploy, with an address like `acceptance+<run id>@example.com` and a password it makes up during the run. Credentials are never written to a file, an issue or the report. Preview accounts live in the preview's own database branch and are deleted with it (#60, #66). It does not run against production unless the human asks, and never signs in to a real person's account.
- **M4 Scope of actions.** The tester only uses the app in the browser at the given URL (by its own rules; `--allowed-origins` also blocks the browser's requests to other hosts, but Playwright says it is not a security boundary and does not affect redirects). It has no shell, file-writing or GitHub tools; the main session files `acceptance` issues from its report after the human agrees.
- **M5 Real run as evidence.** At least one real run is recorded in `docs/evidence/15-acceptance-agent/`, with the scenarios, the report and what was learned. The first run checks the `/preferences` page (#76) at desktop and 400 px width, which is still unchecked, plus scenario E13 (account isolation).

## Design

- `.mcp.json`:
  `{"mcpServers": {"playwright": {"command": "npx", "args": ["@playwright/mcp@0.0.86", "--isolated", "--allowed-origins", "ai-planning-companion.vercel.app;ai-planning-companion-*.vercel.app", "--output-dir", ".playwright-mcp"]}}}`
  Entries are hosts, not `https://` origins: in 0.0.86 `originOrHostGlob` turns a bare host into the pattern `*://<host>/**`, where `*` in `ai-planning-companion-*` matches any preview, while a full origin with `*` in the host is not a valid URL and would match nothing. The 2026-12-03 run on production (`docs/evidence/15-acceptance-agent/`) loaded every page with this setting.
  `.playwright-mcp/` (screenshots, traces) goes in `.gitignore`; screenshots worth keeping are copied into `docs/evidence/` by hand.
- `.claude/agents/simulated-user.md`: name, a description that says when to use it, tools limited to the Playwright MCP tools and `Read` (to read the scenarios), and instructions: read the scenarios, sign up, follow each step, compare with the expected result using what the page shows and saved data, never invent a pass, stop a scenario that would need a missing feature and mark it blocked.
- Rule files in the same PR: CLAUDE.md tech stack row "MCP for Claude Code" becomes "In repo" with the setup note; p3-requirements.md MCP and agent rows get the evidence link.

## Open questions for the human

1. Chat scenarios call Gemini on the free tier, which has a daily limit. Running the whole list at once may hit it; the first run uses page scenarios only.

## Verification

Approve the project MCP server in Claude Code, then run the tester on #76's preview and confirm the report matches what a person sees. `npm run lint` and `npm run format:check` still pass (no app code changes).
