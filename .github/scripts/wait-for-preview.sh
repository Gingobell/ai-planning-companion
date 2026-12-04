#!/usr/bin/env bash
# Waits for Vercel's preview deploy of one commit and checks that its sign-in page loads (#27). Vercel's Git
# integration builds the preview, because it also gives each preview its own Neon database branch; this stage
# makes a failed or broken preview fail the pipeline, and prints the preview URL.
#
# Needs SHA, VERCEL_TOKEN, VERCEL_ORG_ID, VERCEL_PROJECT_ID, PREVIEW_TIMEOUT_SECONDS and PREVIEW_POLL_SECONDS.
# Writes url=<preview URL> to $GITHUB_OUTPUT when it is set.
set -euo pipefail

: "${SHA:?}" "${VERCEL_TOKEN:?}" "${VERCEL_ORG_ID:?}" "${VERCEL_PROJECT_ID:?}"
timeout="${PREVIEW_TIMEOUT_SECONDS:?}"
poll="${PREVIEW_POLL_SECONDS:?}"
api="https://api.vercel.com/v6/deployments?projectId=${VERCEL_PROJECT_ID}&teamId=${VERCEL_ORG_ID}&limit=50"
deadline=$((SECONDS + timeout))

while :; do
  response="$(curl -sS -w '\n%{http_code}' -H "Authorization: Bearer ${VERCEL_TOKEN}" "$api")"
  status="${response##*$'\n'}"
  body="${response%$'\n'*}"
  if [ "$status" != 200 ]; then
    # Vercel explains a refusal (such as a token without access to this team) in error.message.
    echo "::error::The Vercel API answered ${status}: $(jq -r '.error.message // "no message"' <<< "$body" 2> /dev/null)"
    exit 1
  fi
  deployment="$(jq -c --arg sha "$SHA" '[.deployments[] | select(.meta.githubCommitSha == $sha)] | first // empty' \
    <<< "$body")"
  state=NOT_FOUND
  if [ -n "$deployment" ]; then state="$(jq -r '.state // .readyState // "UNKNOWN"' <<< "$deployment")"; fi
  case "$state" in
    READY) break ;;
    ERROR | CANCELED)
      echo "::error::Vercel's preview deploy of ${SHA:0:7} ended in ${state}"
      exit 1
      ;;
  esac
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "::error::No ready preview of ${SHA:0:7} after ${timeout} seconds (last state: ${state})"
    exit 1
  fi
  echo "Preview of ${SHA:0:7}: ${state}"
  sleep "$poll"
done

url="https://$(jq -r .url <<< "$deployment")"
# The first request can wake the database, so allow a slow answer and a few retries.
code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 60 --retry 3 --retry-all-errors "${url}/sign-in" || true)"
if [ "$code" != 200 ]; then
  echo "::error::${url}/sign-in answered ${code:-nothing}, expected 200"
  exit 1
fi

echo "Preview ready: ${url}"
if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "url=${url}" >> "$GITHUB_OUTPUT"; fi
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "Preview deploy: ${url}" >> "$GITHUB_STEP_SUMMARY"; fi
