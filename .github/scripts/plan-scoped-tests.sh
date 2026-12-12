#!/usr/bin/env bash
# Decides what a Scoped tests run runs (.github/workflows/scoped-tests.yml) and writes grep,
# only_changed, shards, label and count to GITHUB_OUTPUT:
# - started by hand: --grep with TAGS (default @smoke);
# - a pull request: --only-changed against its base branch (the specs it changed and every spec
#   that imports a file it changed); a pull request that changes the CI workflows or their scripts
#   changes no test code, so it runs @smoke in 2 shards instead, to exercise the whole pipeline.
# It lists the selection to count it: no test skips eShop entirely, and up to MAX_ONE_SHARD tests
# run in one shard (a second shard costs its own eShop start, about 2.5 minutes).
# Reads EVENT, TAGS, BASE_REF and PR_NUMBER. Needs the base branch's history (fetch-depth: 0).
set -euo pipefail

MAX_ONE_SHARD=${MAX_ONE_SHARD:-60}
CI_FILES='^\.github/(workflows/(setup-eshop-tests|regression|scoped-tests)\.yml|scripts/)'

grep=""
only_changed=""
shards=""
if [[ $EVENT == pull_request ]]; then
  label="pr-${PR_NUMBER}"
  if git diff --name-only "origin/$BASE_REF...HEAD" | grep -qE "$CI_FILES"; then
    grep="@smoke"
    shards=2
  else
    only_changed="origin/$BASE_REF"
  fi
else
  label="tags"
  grep="${TAGS:-@smoke}"
fi

args=(--list)
if [[ -n $grep ]]; then args+=(--grep "$grep"); fi
if [[ -n $only_changed ]]; then args+=(--only-changed="$only_changed"); fi
# Listing loads playwright.config.ts, which needs BASE_URL; nothing is contacted.
listing=$(BASE_URL=http://localhost:5045 pnpm exec playwright test "${args[@]}" 2>&1 || true)
count=$(sed -n 's/^Total: \([0-9]*\) tests\{0,1\} in .*/\1/p' <<< "$listing")
count=${count:-0}

if [[ -z $shards ]]; then
  if (( count > MAX_ONE_SHARD )); then shards=2; else shards=1; fi
fi

echo "Selected $count test(s) (${grep:+--grep $grep}${only_changed:+--only-changed=$only_changed}), $shards shard(s)"
{
  echo "grep=$grep"
  echo "only_changed=$only_changed"
  echo "shards=$shards"
  echo "label=$label"
  echo "count=$count"
} >> "$GITHUB_OUTPUT"
