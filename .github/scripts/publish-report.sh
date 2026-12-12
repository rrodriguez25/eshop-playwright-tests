#!/usr/bin/env bash
# Publishes the merged Playwright HTML report (playwright-report/) to the gh-pages branch, which
# GitHub Pages serves, in a folder per run: runs/<date>-<label>-<run id>-<attempt>/, where the
# label (REPORT_LABEL: regression, tags, pr-<number>) says what kind of run it was. Removes runs
# older than KEEP_DAYS, rewrites the index of runs, and puts the report's link on the run's
# summary. Needs GITHUB_TOKEN with contents: write. The site is public, like the repository.
set -euo pipefail

KEEP_DAYS=${KEEP_DAYS:-14}
REPORT=playwright-report
SITE=$(mktemp -d)
label=$(printf '%s' "${REPORT_LABEL:-run}" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9-' '-')
folder="$(date -u +%Y-%m-%d)-${label}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
remote="https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"
site_url="https://${GITHUB_REPOSITORY_OWNER,,}.github.io/${GITHUB_REPOSITORY#*/}"

if git ls-remote --exit-code --heads "$remote" gh-pages > /dev/null; then
  git clone --quiet --depth 1 --branch gh-pages "$remote" "$SITE"
else
  git init --quiet -b gh-pages "$SITE"
  git -C "$SITE" remote add origin "$remote"
  touch "$SITE/.nojekyll" # serve the report's files as they are, without a Jekyll build
fi
cd "$SITE"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

mkdir -p runs
cp -r "$GITHUB_WORKSPACE/$REPORT" "runs/$folder"

cutoff=$(date -u -d "-$KEEP_DAYS days" +%Y-%m-%d)
for dir in runs/*/; do
  name=$(basename "$dir")
  if [[ ${name:0:10} < $cutoff ]]; then rm -rf "$dir"; fi
done

{
  echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Regression reports</title></head><body>'
  echo "<h1>Regression reports</h1><p>Playwright reports of the last ${KEEP_DAYS} days, newest first.</p><ul>"
  for dir in $(ls -1d runs/*/ | sort -r); do
    name=$(basename "$dir")
    echo "<li><a href=\"runs/$name/\">$name</a></li>"
  done
  echo '</ul></body></html>'
} > index.html

git add -A
git commit --quiet -m "Report for run ${GITHUB_RUN_ID}, attempt ${GITHUB_RUN_ATTEMPT}"
# Another run may have pushed in between: take its commit and try again.
for attempt in 1 2 3 4 5; do
  if git push --quiet origin gh-pages; then break; fi
  if (( attempt == 5 )); then echo "::error::Couldn't push the report to gh-pages"; exit 1; fi
  git pull --quiet --rebase origin gh-pages
done

url="$site_url/runs/$folder/"
echo "Report: $url"
echo "### Playwright report: $url" >> "$GITHUB_STEP_SUMMARY"
echo "Pages can take a minute to publish a new report. Every report: $site_url/" >> "$GITHUB_STEP_SUMMARY"
