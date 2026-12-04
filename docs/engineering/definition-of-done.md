# Definition of Done

An issue is done only when every item below holds for the pull request that closes it. The PR template links here; the reviewer checks it with the C.L.E.A.R. points in [CLAUDE.md](../../CLAUDE.md). An item that does not apply (for example a docs-only change) is marked "n/a" in the PR, with a reason.

## Done for every issue

1. Every acceptance criterion in the issue is met and can be shown: a test, a check run or a screenshot.
2. `npm run lint`, `npm run typecheck`, `npm test`, `npm run format:check` and `npm run build` pass, and CI is green, including the `security` job.
3. TDD features follow [tdd-workflow.md](tdd-workflow.md), with red and green commits and evidence in `docs/evidence/`.
4. Rule files changed by the work are updated in the same PR (rule file table in CLAUDE.md).
5. The other partner approved the PR after a C.L.E.A.R. review.

## Security acceptance criteria

These are course security gate 7. Each one points at the rule it checks in CLAUDE.md, "Security (OWASP Top 10 awareness)"; the rule itself lives there.

6. **Access control.** Every new read or write of personal data goes through `getCurrentUser()` and its scoped repositories, and no user id is taken from the request. Any cross-user access (such as the reminder job's `DueReminderSource`) is server-only and named in the PR.
7. **Input and model output.** Every new user input and every model answer is validated (zod or a domain rule) before it reaches the domain or the database. Model output is a proposal and passes the same rules as a direct edit.
8. **Secrets.** No secret, token or real credential is in the diff, the evidence files or test data; new environment variables appear in `.env.example` with placeholders only. The Gitleaks pre-commit hook and CI scan pass.
9. **Dependencies.** A new dependency has a reason in the PR and a row or note in the CLAUDE.md tech stack; `npm audit --audit-level=high` is clean.
10. **Logging and errors.** Nothing new logs private conversation content, task text or tokens; error messages shown to users reveal no internal details.
11. **Security review.** Changes under `src/` (and changes to `.claude/`, `.github/`, `.mcp.json` or migrations) were reviewed by the `security-reviewer` sub-agent, and every finding is fixed or explained in the PR.
