#!/usr/bin/env bash
# Publishes the run's reports to the gh-pages branch, which GitHub Pages serves, in a folder per
# run: runs/<date>-<label>-<run id>-<attempt>/, where the label (REPORT_LABEL: regression,
# regression-<branch>, tags, pr-<number>) says what kind of run it was. Without ALLURE the folder
# is the merged Playwright HTML report (playwright-report/). With ALLURE=true it holds playwright/,
# and pnpm report:site adds allure/ and summary/ and, for main, the shared history/, latest/,
# badge/ and coverage/ (docs/reporting.md; it reads EXPECTED_TESTS, SHARDS, SHARDS_REPORTED and
# ALLURE_RESULTS_DIR). Removes runs older than KEEP_DAYS (only runs/), rewrites the index, and puts
# the links on the run's summary. Needs GITHUB_TOKEN with contents: write. The site is public, like
# the repository.
set -euo pipefail

KEEP_DAYS=${KEEP_DAYS:-14}
REPORT=playwright-report
SITE=$(mktemp -d)
label=$(printf '%s' "${REPORT_LABEL:-run}" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9-' '-')
folder="$(date -u +%Y-%m-%d)-${label}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
# PAGES_REMOTE: another remote, for trying the script against a local repository.
remote=${PAGES_REMOTE:-"https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"}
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

# The index lists every run in runs/, so it is rebuilt from the folders rather than merged.
write_index() {
  {
    echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>eShop test reports</title></head><body>'
    echo '<h1>eShop test reports</h1><ul>'
    if [[ -d latest/summary ]]; then echo '<li><a href="latest/summary/">Latest Regression on main</a></li>'; fi
    if [[ -d coverage ]]; then echo '<li><a href="coverage/">Coverage</a></li>'; fi
    echo "</ul><h2>Runs</h2><p>The last ${KEEP_DAYS} days, newest first.</p><ul>"
    for dir in $(ls -1d runs/*/ | sort -r); do
      name=$(basename "$dir")
      if [[ -d runs/$name/summary ]]; then href="runs/$name/summary/"
      elif [[ -d runs/$name/playwright ]]; then href="runs/$name/playwright/"
      else href="runs/$name/"; fi
      echo "<li><a href=\"$href\">$name</a></li>"
    done
    echo '</ul></body></html>'
  } > index.html
}

# Playwright's report follows the system theme, and its dark mode greys the tag colours: open it
# in light mode unless the reader picked Dark in its settings (localStorage.theme). The report
# saves its default, "system", on first open, and every report on the site shares the storage, so
# "system" counts as no choice.
sed -i 's|<head>|<head><script>try{if(localStorage.theme!=="dark-mode")localStorage.theme="light-mode"}catch(e){}</script>|' \
  "$GITHUB_WORKSPACE/$REPORT/index.html"

site_built=false
mkdir -p runs
if [[ ${ALLURE:-false} == true ]]; then
  mkdir -p "runs/$folder"
  cp -r "$GITHUB_WORKSPACE/$REPORT" "runs/$folder/playwright"
  if SITE_DIR="$SITE" RUN_FOLDER="runs/$folder" SITE_URL="$site_url" KEEP_DAYS="$KEEP_DAYS" ALLURE_RESULTS_DIR="$GITHUB_WORKSPACE/$ALLURE_RESULTS_DIR" \
    pnpm --dir "$GITHUB_WORKSPACE" -s report:site; then
    site_built=true
  else
    # Whatever the site builder half-wrote (history, latest, badge) is dropped; the Playwright
    # report, which needs none of it, still goes out.
    echo "::warning::The report site couldn't be built; publishing the Playwright report only"
    git reset --quiet --hard
    git clean --quiet -fd
    mkdir -p "runs/$folder"
    cp -r "$GITHUB_WORKSPACE/$REPORT" "runs/$folder/playwright"
  fi
else
  cp -r "$GITHUB_WORKSPACE/$REPORT" "runs/$folder"
fi

cutoff=$(date -u -d "-$KEEP_DAYS days" +%Y-%m-%d)
for dir in runs/*/; do
  name=$(basename "$dir")
  if [[ ${name:0:10} < $cutoff ]]; then rm -rf "$dir"; fi
done

write_index
git add -A
git commit --quiet -m "Report for run ${GITHUB_RUN_ID}, attempt ${GITHUB_RUN_ATTEMPT}"
# Another run may have pushed in between: replay this commit on top of it and try again. Both
# runs rewrote index.html, so a clash there is settled with this commit's side (-X theirs, in a
# rebase) and the index rebuilt from the merged runs/. Main's runs that write history/ never
# overlap (the Regression workflow's concurrency group); a seeded run on main queues apart but
# writes only its own run folder, so history/ has no second writer.
for attempt in 1 2 3 4 5; do
  if git push --quiet origin gh-pages; then break; fi
  if (( attempt == 5 )); then echo "::error::Couldn't push the report to gh-pages"; exit 1; fi
  git fetch --quiet origin gh-pages
  git rebase --quiet -X theirs origin/gh-pages
  write_index
  git add index.html
  git commit --quiet --amend --no-edit
done

if [[ $site_built == true ]]; then
  # report:site has already written the verdict and the summary's link to the job summary.
  url="$site_url/runs/$folder/summary/"
  echo "Summary: $url"
  {
    echo "- [Allure report]($site_url/runs/$folder/allure/)"
    echo "- [Playwright report]($site_url/runs/$folder/playwright/)"
  } >> "$GITHUB_STEP_SUMMARY"
else
  url="$site_url/runs/$folder/"
  if [[ -d runs/$folder/playwright ]]; then url+="playwright/"; fi
  echo "Report: $url"
  printf '### Reports\n\n- [Playwright report](%s)\n' "$url" >> "$GITHUB_STEP_SUMMARY"
fi
# One link per bullet: GitHub's Markdown joins lines that have no blank line between them.
printf -- '- [Every report](%s/)\n\nPages can take a minute to publish a new report.\n' "$site_url" >> "$GITHUB_STEP_SUMMARY"
