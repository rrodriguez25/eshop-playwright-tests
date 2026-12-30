#!/usr/bin/env bash
# Decides what a Scoped tests run runs (.github/workflows/scoped-tests.yml) and writes grep,
# only_changed, shards, label and count to GITHUB_OUTPUT:
# - started by hand: --grep with the ticked tags (each checkbox in TAG_INPUTS is a tag: input x-y is
#   @x-y) and the OTHER pattern, joined with |; nothing selected fails the run;
# - a pull request: --only-changed against its base branch (the specs it changed and every spec
#   that imports a file it changed). One that changes the CI workflows or their scripts runs in 2
#   shards, to exercise the whole pipeline; if it changes no test code, --only-changed selects
#   nothing and it runs @smoke instead. --grep and --only-changed would combine as AND, so a PR that
#   changes both (the issue fixer's: the pins and the unwrapped tests) runs only its changed specs.
# It lists the selection to count it: no test skips eShop entirely, and up to MAX_ONE_SHARD tests
# run in one shard (a second shard costs its own eShop start, about 2.5 minutes).
# Reads EVENT, TAG_INPUTS (the workflow's inputs as JSON), OTHER, BASE_REF and PR_NUMBER. Needs the base branch's history (fetch-depth: 0).
set -euo pipefail

MAX_ONE_SHARD=${MAX_ONE_SHARD:-60}
CI_FILES='^\.github/(workflows/(setup-eshop-tests|regression|scoped-tests)\.yml|scripts/)'

# Lists the selection and sets count to how many tests it has. Listing loads playwright.config.ts,
# which needs BASE_URL; nothing is contacted. A listing with no "Total:" line failed to load the
# tests (a spec that throws on import, a config error): that stops the plan, so a PR whose tests
# can't load never passes with no test run.
count_tests() {
  local args=(--list) listing
  if [[ -n $grep ]]; then args+=(--grep "$grep"); fi
  if [[ -n $only_changed ]]; then args+=(--only-changed="$only_changed"); fi
  listing=$(BASE_URL=http://localhost:5045 pnpm exec playwright test "${args[@]}" 2>&1 || true)
  count=$(sed -n 's/^Total: \([0-9]*\) tests\{0,1\} in .*/\1/p' <<< "$listing")
  if [[ -z $count ]]; then
    echo "$listing"
    echo "::error::Listing the tests failed: playwright test --list printed no Total line."
    exit 1
  fi
}

grep=""
only_changed=""
shards=""
count=""
if [[ $EVENT == pull_request ]]; then
  label="pr-${PR_NUMBER}"
  only_changed="origin/$BASE_REF"
  if git diff --name-only "origin/$BASE_REF...HEAD" | grep -qE "$CI_FILES"; then
    shards=2
    count_tests
    if (( count == 0 )); then
      only_changed=""
      grep="@smoke"
      count=""
    fi
  fi
else
  label="tags"
  # Every ticked checkbox in scoped-tests.yml is a tag: input x-y → @x-y. `other` is the free-text
  # pattern. The ticked tags and OTHER are joined with |.
  mapfile -t selected < <(node -e '
    const inputs = JSON.parse(process.argv[1]) ?? {};
    for (const [key, value] of Object.entries(inputs)) if (key !== "other" && value === true) console.log(`@${key}`);
  ' "${TAG_INPUTS:-null}")
  if [[ -n ${OTHER:-} ]]; then selected+=("$OTHER"); fi
  if (( ${#selected[@]} == 0 )); then
    echo "::error::No tag ticked and no pattern given: tick at least one tag, or fill in other."
    exit 1
  fi
  grep=$(IFS='|'; echo "${selected[*]}")
fi

if [[ -z $count ]]; then count_tests; fi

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
