#!/bin/sh
# Checks .claude/hooks/pre-push-sync.sh against throwaway repositories, with no network and no GitHub calls.
# The layout matches a Claude Code worktree session: CLAUDE_PROJECT_DIR is the main checkout, whose local main
# is behind origin/main, while the session (the hook input's cwd) is a worktree branch cut from origin/main.
# Run: sh .claude/hooks/pre-push-sync.test.sh
set -u
hook="$(cd "$(dirname "$0")" && pwd)/pre-push-sync.sh"
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT
failures=0

# A fake gh so the test never reaches GitHub: no user, no open pull requests.
mkdir "$tmp/bin"
printf '#!/bin/sh\nexit 1\n' >"$tmp/bin/gh"
chmod +x "$tmp/bin/gh"
PATH="$tmp/bin:$PATH"
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

commit() { printf '%s\n' "$2" >"$1/$2.txt" && git -C "$1" add . && git -C "$1" commit -qm "$2"; }

git init -q --bare -b main "$tmp/origin.git"
git clone -q "$tmp/origin.git" "$tmp/main" 2>/dev/null
commit "$tmp/main" base && git -C "$tmp/main" push -q origin main
# The partner moves origin/main ahead; the main checkout's local main stays behind.
git clone -q "$tmp/origin.git" "$tmp/partner"
commit "$tmp/partner" partner-1 && commit "$tmp/partner" partner-2 && git -C "$tmp/partner" push -q origin main
git -C "$tmp/main" fetch -q origin
# The session's worktree is cut from origin/main and adds one commit. A second local branch stays on the old base.
git -C "$tmp/main" worktree add -q -b claude/feature "$tmp/wt" origin/main 2>/dev/null
commit "$tmp/wt" feature
git -C "$tmp/wt" branch -q old-branch "$(git -C "$tmp/main" rev-parse main)"

run() { # run <cwd> <command>: prints the hook's exit code, then its stderr
  jq -n --arg cwd "$1" --arg cmd "$2" '{cwd: $cwd, tool_input: {command: $cmd}}' |
    CLAUDE_PROJECT_DIR="$tmp/main" sh "$hook" 2>"$tmp/stderr"
  echo "$?"
}
expect() { # expect <name> <code> <cwd> <command> [text the message must contain]
  code=$(run "$3" "$4")
  ok=yes
  [ "$code" = "$2" ] || ok=no
  [ -z "${5:-}" ] || grep -Fq -- "$5" "$tmp/stderr" || ok=no
  if [ "$ok" = yes ]; then
    echo "ok   $1"
  else
    failures=$((failures + 1))
    echo "FAIL $1: exit $code, expected $2${5:+ with \"$5\"}"
    sed 's/^/     /' "$tmp/stderr"
  fi
}
clear_marker() { rm -f "$(git -C "$1" rev-parse --absolute-git-dir)/claude-push-check"; }

expect "HEAD:<name> from an up-to-date worktree passes" 0 "$tmp/wt" "git push -u origin HEAD:feat/feature"
expect "<branch>:<name> from a worktree passes" 0 "$tmp/wt" "git push origin claude/feature:feat/feature"
expect "plain git push from a worktree passes" 0 "$tmp/wt" "git push"
expect "text that mentions a push is ignored" 0 "$tmp/wt" 'echo "then git push origin x"'
clear_marker "$tmp/wt"
expect "a stale <branch>:<name> pauses and names both" 2 "$tmp/wt" "git push origin old-branch:feat/old" \
  "before pushing old-branch to feat/old:"
expect "the stale branch is compared with origin/main" 2 "$tmp/wt" "git push origin old-branch:feat/older" \
  "main has 2 commit(s) this branch does not have."
expect "the same findings pass the second time" 0 "$tmp/wt" "git push origin old-branch:feat/older"
clear_marker "$tmp/wt"
expect "checkout then push checks the named branch" 2 "$tmp/wt" \
  "git checkout -q old-branch && git push origin old-branch" "before pushing old-branch to old-branch:"
clear_marker "$tmp/wt"
expect "the main checkout pushing HEAD:<name> names HEAD and the destination" 2 "$tmp/main" \
  "git push origin HEAD:feat/from-main 2>&1" "before pushing HEAD (main) to feat/from-main:"
expect "deleting a remote branch passes" 0 "$tmp/wt" "git push origin --delete feat/old"

[ "$failures" -eq 0 ] && echo "all passed" || echo "$failures failed"
[ "$failures" -eq 0 ]
