#!/usr/bin/env bash
# Tests for wait-for-preview.sh with a stand-in for curl. Run: bash .github/scripts/wait-for-preview.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/wait-for-preview.sh"
failures=0
sha=abcdef1234567890

# The stand-in curl answers the Vercel API with one line of $log/states per call (READY, BUILDING, ERROR or NONE
# for no deployment of this commit yet) and answers the sign-in page with $SIGN_IN_CODE.
setup() {
  log="$(mktemp -d)"
  mkdir "$log/bin"
  cat > "$log/bin/curl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *api.vercel.com*)
    n=$(( $(cat "$LOG/calls" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$LOG/calls"
    state="$(sed -n "${n}p" "$LOG/states")"; [ -n "$state" ] || state="$(tail -1 "$LOG/states")"
    if [ "$state" = FORBIDDEN ]; then printf '%s\n403' '{"error":{"code":"forbidden","message":"Not authorized"}}'; exit 0; fi
    if [ "$state" = NONE ]; then echo '{"deployments":[{"url":"other.vercel.app","state":"READY","meta":{"githubCommitSha":"0000"}}]}'
    else echo "{\"deployments\":[{\"url\":\"app-git-x.vercel.app\",\"state\":\"$state\",\"meta\":{\"githubCommitSha\":\"$SHA\"}}]}"; fi
    echo 200 ;;
  *sign-in*) echo "$*" > "$LOG/sign-in.args"; printf '%s' "$SIGN_IN_CODE" ;;
esac
EOF
  chmod +x "$log/bin/curl"
  : > "$log/output"
}

run() {
  LOG="$log" PATH="$log/bin:$PATH" SHA="$sha" VERCEL_TOKEN=t VERCEL_ORG_ID=team_1 VERCEL_PROJECT_ID=prj_1 \
    PREVIEW_TIMEOUT_SECONDS="${TIMEOUT:-30}" PREVIEW_POLL_SECONDS=0 SIGN_IN_CODE="${SIGN_IN_CODE:-200}" \
    GITHUB_OUTPUT="$log/output" bash "$script" > "$log/out" 2>&1
}

check() {
  local name="$1" result="$2"
  if [ "$result" = ok ]; then echo "ok   $name"; else echo "FAIL $name: $result"; failures=$((failures + 1)); fi
}

# 1. Waits while the commit has no deploy or is building, then checks sign-in and outputs the URL.
setup
printf 'NONE\nBUILDING\nREADY\n' > "$log/states"
run
status=$?
r=ok
[ "$status" -eq 0 ] || r="exit $status: $(cat "$log/out")"
[ "$(cat "$log/calls")" = 3 ] || r="asked Vercel $(cat "$log/calls") times, expected 3"
grep -q "https://app-git-x.vercel.app/sign-in" "$log/sign-in.args" || r="sign-in page not checked"
grep -qx "url=https://app-git-x.vercel.app" "$log/output" || r="no url output"
check "waits for the commit's preview, checks sign-in, outputs the URL" "$r"

# 2. A failed deploy fails the stage.
setup
printf 'BUILDING\nERROR\n' > "$log/states"
run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
grep -q "ended in ERROR" "$log/out" || r="no error message"
[ -s "$log/output" ] && r="url output on failure"
check "fails when Vercel's deploy fails" "$r"

# 3. A preview whose sign-in page does not load fails the stage.
setup
echo READY > "$log/states"
SIGN_IN_CODE=500 run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
grep -q "answered 500" "$log/out" || r="no error message"
check "fails when the sign-in page does not answer 200" "$r"

# 4. No ready preview before the timeout fails the stage.
setup
echo BUILDING > "$log/states"
TIMEOUT=0 run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
grep -q "No ready preview" "$log/out" || r="no timeout message"
check "fails when no preview is ready in time" "$r"

# 5. When the Vercel API refuses the token, the stage fails and shows Vercel's reason.
setup
echo FORBIDDEN > "$log/states"
run
status=$?
r=ok
[ "$status" -ne 0 ] || r="exit 0"
grep -q "answered 403: Not authorized" "$log/out" || r="reason not shown: $(cat "$log/out")"
check "shows Vercel's reason when the API refuses" "$r"

echo
[ "$failures" -eq 0 ] && echo "all passed" || echo "$failures failed"
exit "$failures"
