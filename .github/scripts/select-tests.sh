#!/usr/bin/env bash
# Decides which tests a Regression run runs, and writes `args` (for playwright test) and `label`
# (for the step's name) to GITHUB_OUTPUT:
# - started by hand: the whole suite, or only @smoke when started with scope: smoke;
# - a pull request: only the spec files it changed and those that import a file it changed
#   (playwright's --only-changed), so a change to shared code (a page object, fixture or helper)
#   runs the whole suite. A pull request that changes Regression itself runs the whole suite,
#   since it changes no test code.
# Reads GITHUB_EVENT_NAME, SCOPE (the scope input) and BASE_REF (the pull request's base branch).
# Needs the base branch's history: the checkout uses fetch-depth: 0.
set -euo pipefail

if [[ $GITHUB_EVENT_NAME == pull_request ]]; then
  if git diff --name-only "origin/$BASE_REF...HEAD" \
    | grep -qE '^\.github/(workflows/regression\.yml|scripts/)'; then
    label=full
    args=""
  else
    label=changed
    args="--only-changed=origin/$BASE_REF"
  fi
elif [[ ${SCOPE:-full} == smoke ]]; then
  label=smoke
  args="--grep @smoke"
else
  label=full
  args=""
fi

echo "Running: ${label} (${args:-the whole suite})"
{
  echo "label=$label"
  echo "args=$args"
} >> "$GITHUB_OUTPUT"
