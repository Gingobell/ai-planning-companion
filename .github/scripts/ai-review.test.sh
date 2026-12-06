#!/usr/bin/env bash
# Tests for ai-review.sh with stand-ins for gh and claude. Run: bash .github/scripts/ai-review.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/ai-review.sh"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
failures=0

# Each case gets fresh stand-ins. FAKE_DIFF, FAKE_DIFF_FAILS, FAKE_REVIEW and FAKE_CLAUDE_FAILS shape them; calls
# are logged under $log.
setup() {
  log="$(mktemp -d)"
  mkdir "$log/bin"
  cat > "$log/bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "$*" >> "$LOG/gh.calls"
case "$1 $2" in
  "pr view") echo '{"title":"feat: add things","body":"Closes #1","headRefOid":"abcdef1234567"}' ;;
  "pr diff") [ -n "${FAKE_DIFF_FAILS:-}" ] && exit 1; printf '%s' "$FAKE_DIFF" ;;
  "pr comment") cat "$5" > "$LOG/comment.md" ;;
esac
EOF
  cat > "$log/bin/claude" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$@" > "$LOG/claude.args"
pwd > "$LOG/claude.cwd"
env | grep -E "^(ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN)=" | sort > "$LOG/claude.env"
cat > "$LOG/claude.stdin"
[ -n "${FAKE_CLAUDE_FAILS:-}" ] && { echo "Invalid API key"; exit 1; }
printf '%s' "$FAKE_REVIEW"
EOF
  chmod +x "$log/bin/gh" "$log/bin/claude"
}

# GitHub passes a secret that is not set as an empty string, so the credentials are always present in the
# environment; TOKEN and KEY choose their values (by default only the subscription token is set).
run() {
  (cd "$repo" && LOG="$log" PATH="$log/bin:$PATH" AI_REVIEW_MODEL=test-model AI_REVIEW_MAX_DIFF_BYTES="${MAX:-1000}" \
    CLAUDE_CODE_OAUTH_TOKEN="${TOKEN-oauth-token}" ANTHROPIC_API_KEY="${KEY-}" \
    FAKE_DIFF="${FAKE_DIFF:-}" FAKE_REVIEW="${FAKE_REVIEW:-}" bash "$script" 42 > "$log/out" 2>&1)
}

check() {
  local name="$1" result="$2"
  if [ "$result" = ok ]; then echo "ok   $name"; else echo "FAIL $name: $result"; failures=$((failures + 1)); fi
}

has() { grep -qF -- "$2" "$1" 2>/dev/null; }

# 1. A review is posted with the C.L.E.A.R. heading, the model's text and the commit it covers.
setup
FAKE_DIFF="diff --git a/x.ts b/x.ts" FAKE_REVIEW="Verdict: fine." run
status=$?
r=ok
[ "$status" -eq 0 ] || r="exit $status: $(cat "$log/out")"
has "$log/comment.md" "### AI review (C.L.E.A.R.)" || r="no heading"
has "$log/comment.md" "Verdict: fine." || r="review text missing"
has "$log/comment.md" "test-model) of abcdef1" || r="footer missing model or commit"
check "posts the review with heading and footer" "$r"

# 2. Claude gets the title, description and diff on stdin, the C.L.E.A.R. points from CLAUDE.md, no tools, and runs
#    outside the repository so project settings and hooks do not load.
r=ok
has "$log/claude.stdin" "Title: feat: add things" || r="no title"
has "$log/claude.stdin" "Closes #1" || r="no description"
has "$log/claude.stdin" "diff --git a/x.ts b/x.ts" || r="no diff"
has "$log/claude.args" "**Risk:**" || r="C.L.E.A.R. points not in the system prompt"
grep -qx -- "--tools" "$log/claude.args" && [ "$(grep -A1 -x -- '--tools' "$log/claude.args" | tail -1)" = "" ] \
  || r="tools not disabled"
grep -qx "test-model" "$log/claude.args" || r="model not passed"
case "$(cat "$log/claude.cwd")" in "$repo"*) r="claude ran inside the repository" ;; esac
check "sends the pull request as data with no tools, outside the repo" "$r"

# 3. A diff over the limit is cut, and the prompt says so.
setup
MAX=10 FAKE_DIFF="0123456789ABCDEFGHIJ" FAKE_REVIEW="Verdict: partial." run
r=ok
has "$log/claude.stdin" "0123456789" || r="kept part missing"
has "$log/claude.stdin" "ABCDEFGHIJ" && r="diff not cut"
has "$log/claude.stdin" "cut at 10 of 20 bytes" || r="no cut note"
check "cuts a diff over the limit and says so" "$r"

# 4. When GitHub returns no diff, a short comment says so and Claude is not called.
setup
FAKE_DIFF_FAILS=1 run
status=$?
r=ok
[ "$status" -eq 0 ] || r="exit $status"
[ -f "$log/claude.args" ] && r="claude was called"
has "$log/comment.md" "did not return this pull request's diff" || r="no explanation posted"
check "explains a missing diff without calling Claude" "$r"

# 5. When Claude fails or answers nothing, the job fails and nothing is posted.
setup
FAKE_CLAUDE_FAILS=1 FAKE_DIFF="d" run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
[ -f "$log/comment.md" ] && r="a comment was posted"
has "$log/out" "Invalid API key" || r="claude's error not shown"
check "fails without posting when Claude fails, and shows its error" "$r"

setup
FAKE_DIFF="d" FAKE_REVIEW="" run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
[ -f "$log/comment.md" ] && r="a comment was posted"
check "fails without posting when Claude answers nothing" "$r"

# 6. Either credential works: the subscription token alone, or an API key, which wins when both are set. Claude
#    never sees an empty one.
setup
FAKE_DIFF="d" FAKE_REVIEW="V" run
r=ok
[ "$(cat "$log/claude.env")" = "CLAUDE_CODE_OAUTH_TOKEN=oauth-token" ] || r="token only: $(cat "$log/claude.env")"
setup
KEY=api-key FAKE_DIFF="d" FAKE_REVIEW="V" run
[ "$(cat "$log/claude.env")" = "ANTHROPIC_API_KEY=api-key" ] || r="both set: $(cat "$log/claude.env")"
setup
TOKEN="" KEY=api-key FAKE_DIFF="d" FAKE_REVIEW="V" run
[ "$(cat "$log/claude.env")" = "ANTHROPIC_API_KEY=api-key" ] || r="key only: $(cat "$log/claude.env")"
check "uses the API key when set, otherwise the subscription token" "$r"

# 7. With neither credential, the job fails with a clear message before reading the pull request.
setup
TOKEN="" FAKE_DIFF="d" FAKE_REVIEW="V" run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
has "$log/out" "CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY" || r="no clear message"
[ -f "$log/gh.calls" ] && r="read the pull request anyway"
check "fails clearly when no credential is set" "$r"

echo
[ "$failures" -eq 0 ] && echo "all passed" || echo "$failures failed"
exit "$failures"
