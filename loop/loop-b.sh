#!/usr/bin/env bash
# loop/loop-b.sh: Loop B's entry script, failure triage (docs/loop-system.md, "Loop B"). Usually
# started from a launch script in .loop/launch/, not typed by hand.
#
#   loop/loop-b.sh --run <Regression run id> [options]
#
# Exit codes: 0 the run finished, 1 it stopped for a person, 2 the command was wrong.
set -uo pipefail

# A run spends money on agents, so only a person starts one, from their own terminal. Claude Code
# sets CLAUDECODE in every command it runs; there's no override.
if [[ -n ${CLAUDECODE:-} ]]; then
  echo "loop-b.sh: refusing to start from a Claude session. Start loop runs from your own terminal, with the launch script or loop/loop-b.sh." >&2
  exit 2
fi

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
source "$LOOP_LIB/preflight.sh"
source "$LOOP_LIB/run-agent.sh"
source "$LOOP_LIB/git.sh"
load_config

usage() {
  cat << 'EOF'
Usage: loop/loop-b.sh --run <run id> [options]

Triages a failed Regression run: the failure-triager sorts its failures into test issues, eShop
bugs and environment findings; test-writer fixes the test issues and logs the bugs, test-reviewer
reviews them, and the run opens a draft pull request with the report. Before starting, put eShop's
clone (ESHOP_SOURCE_DIR) on the commit the run tested and restart eShop.

Options (each overrides the setting of the same name in loop/config.sh for this run):
  --run <run id>             The Regression run on GitHub Actions (its number in the run's URL)
  --notes <file>             The requester's notes, added to the writer's and reviewer's prompts
  --timeout <minutes>        Time limit for the whole run
  --max-rounds <n>           Review rounds before stopping
  --repeat-each <n>          How many times the reviewer runs each changed spec
  --budget-usd <n>           Cost cap per agent call
  --base-branch <branch>     Branch the run starts from and opens its pull request against
  --local                    Don't push, open a pull request or record a score
EOF
}

fail_usage() {
  echo "$*" >&2
  usage >&2
  exit 2
}

# --- The command line -------------------------------------------------------------------------

[[ ${1:-} == -h || ${1:-} == --help ]] && { usage; exit 0; }

TRIAGED_RUN="" NOTES_FILE="" LOOP_LOCAL=0
LOOP_RUNS_DIR=${LOOP_RUNS_DIR:-$LOOP_HOME/.loop/runs}
need_value() { (( $2 >= 2 )) || fail_usage "$1 needs a value."; }
need_number() { [[ $2 =~ ^[0-9]+$ ]] || fail_usage "$1 takes a whole number, not '$2'."; }
while (( $# )); do
  case $1 in
    --run) need_value "$1" $#; need_number "$1" "$2"; TRIAGED_RUN=$2; shift 2 ;;
    --notes) need_value "$1" $#; NOTES_FILE=$2; shift 2 ;;
    --timeout) need_value "$1" $#; need_number "$1" "$2"; LOOP_TIMEOUT_MIN=$2; shift 2 ;;
    --max-rounds) need_value "$1" $#; need_number "$1" "$2"; LOOP_MAX_ROUNDS=$2; shift 2 ;;
    --repeat-each) need_value "$1" $#; need_number "$1" "$2"; LOOP_REPEAT_EACH=$2; shift 2 ;;
    --budget-usd) need_value "$1" $#; [[ $2 =~ ^[0-9]+(\.[0-9]+)?$ ]] || fail_usage "--budget-usd takes a number."
      LOOP_BUDGET_USD=$2; shift 2 ;;
    --base-branch) need_value "$1" $#; LOOP_BASE_BRANCH=$2; shift 2 ;;
    --local) LOOP_LOCAL=1; shift ;;
    *) fail_usage "Unknown option: $1" ;;
  esac
done
[[ -n $TRIAGED_RUN ]] || fail_usage "--run is required."
(( LOOP_TIMEOUT_MIN > 0 && LOOP_MAX_ROUNDS > 0 && LOOP_REPEAT_EACH > 0 )) ||
  fail_usage "--timeout, --max-rounds and --repeat-each must be above 0."
if [[ -n $NOTES_FILE ]]; then
  [[ -f $NOTES_FILE ]] || fail_usage "Notes file not found: $NOTES_FILE"
  NOTES_FILE="$(cd "$(dirname "$NOTES_FILE")" && pwd)/$(basename "$NOTES_FILE")"
fi

# --- The run to triage, fetched before the lock -------------------------------------------------
# Agents can't use gh, so the script fetches everything the triager reads. A run that can't be
# triaged is refused here, before any record, lock or worktree.

refuse() { echo "loop-b.sh: $*" >&2; exit 1; }
cd "$LOOP_HOME" || exit 1
FETCH=$(mktemp -d)
trap 'rm -rf "$FETCH"' EXIT

view=$(gh run view "$TRIAGED_RUN" --json status,conclusion,workflowName,headSha,url 2> "$FETCH/gh.stderr") ||
  refuse "gh run view $TRIAGED_RUN failed: $(tr '\n' ' ' < "$FETCH/gh.stderr")"
IFS=$'\t' read -r run_status run_workflow TRIAGED_URL < <(node -e '
  const v = JSON.parse(process.argv[1]);
  console.log([v.status, v.workflowName, v.url].join("\t"));
' "$view")
[[ $run_status == completed ]] || refuse "run $TRIAGED_RUN is still running ($run_status); triage it once it has finished."
[[ $run_workflow == Regression ]] ||
  refuse "run $TRIAGED_RUN is a $run_workflow run, not a Regression run: Loop B triages Regression runs only."

gh run download "$TRIAGED_RUN" -n playwright-report -D "$FETCH/report" > /dev/null 2>> "$FETCH/gh.stderr" ||
  refuse "couldn't download run $TRIAGED_RUN's playwright-report artifact (it's kept 14 days): $(tr '\n' ' ' < "$FETCH/gh.stderr")"
RESULTS="$FETCH/report/test-results/run-results.json"
[[ -f $FETCH/report/test-results/run.json ]] ||
  refuse "run $TRIAGED_RUN predates run.json (what a run tested); triage a Regression run started since Loop B was added."
[[ -f $RESULTS ]] || refuse "run $TRIAGED_RUN's playwright-report artifact has no run-results.json."
failure_count=$(node "$LOOP_LIB/failures.mjs" "$RESULTS" "$FETCH/failures.md") ||
  refuse "couldn't read run $TRIAGED_RUN's run-results.json."
if (( failure_count == 0 )); then
  echo "Nothing to triage: run $TRIAGED_RUN has no unexpected failure (a known bug that showed is already logged)."
  exit 0
fi

gh run download "$TRIAGED_RUN" -p 'eshop-log-*' -D "$FETCH/logs" > /dev/null 2>> "$FETCH/gh.stderr" ||
  echo "loop-b.sh: no eshop-log artifacts for run $TRIAGED_RUN; the triager works without eShop's logs." >&2
mkdir -p "$FETCH/history"
for file in summary-history.jsonl history.jsonl; do
  gh api "repos/{owner}/{repo}/contents/history/$file?ref=gh-pages" -H 'Accept: application/vnd.github.raw' \
    > "$FETCH/history/$file" 2> /dev/null || : > "$FETCH/history/$file"
done

run_json="$FETCH/report/test-results/run.json"
ESHOP_REPOSITORY=$(node "$LOOP_LIB/json.mjs" get "$run_json" eshopRepository)
ESHOP_COMMIT=$(node "$LOOP_LIB/json.mjs" get "$run_json" eshopCommit)
SEEDED=$(node "$LOOP_LIB/json.mjs" get "$run_json" seeded)
SUITE_COMMIT=$(node "$LOOP_LIB/json.mjs" get "$run_json" suiteCommit)

# --- The run's record, lock and end -------------------------------------------------------------

RUN_STAMP=$(date +%Y-%m-%d-%H%M%S)
RUN_ID="$RUN_STAMP-b-triage-$TRIAGED_RUN"
RUN_DIR="$LOOP_RUNS_DIR/$RUN_ID"
RUN_BRANCH="" RUN_WORKTREE="" TRIAGE_WORKTREE=""
LOOP_DEADLINE=$(( $(date +%s) + LOOP_TIMEOUT_MIN * 60 ))
EVIDENCE="$RUN_DIR/evidence"
mkdir -p "$EVIDENCE"

# The triager's evidence; run.json, which says whether the run was seeded, stays outside it.
mv "$FETCH/failures.md" "$RESULTS" "$EVIDENCE/"
[[ -f $FETCH/report/test-results/known-bugs.json ]] && mv "$FETCH/report/test-results/known-bugs.json" "$EVIDENCE/"
mv "$run_json" "$RUN_DIR/run.json"
mv "$FETCH/report/playwright-report" "$EVIDENCE/playwright-report"
for log in "$FETCH"/logs/eshop-log-*; do [[ -d $log ]] && mv "$log" "$EVIDENCE/"; done
mv "$FETCH/history" "$EVIDENCE/history"

{
  printf 'run_id\t%s\nloop\tb\ntriaged_run\t%s\nrun_url\t%s\nfailures\t%s\n' \
    "$RUN_ID" "$TRIAGED_RUN" "$TRIAGED_URL" "$failure_count"
  printf 'eshop\t%s@%s\nseeded\t%s\nsuite_commit\t%s\n' "$ESHOP_REPOSITORY" "$ESHOP_COMMIT" "$SEEDED" "$SUITE_COMMIT"
  printf 'started\t%s\nnotes\t%s\ntimeout_min\t%s\nmax_rounds\t%s\nrepeat_each\t%s\nbudget_usd\t%s\n' \
    "$(date '+%Y-%m-%d %H:%M')" "${NOTES_FILE#"$LOOP_HOME"/}" "$LOOP_TIMEOUT_MIN" "$LOOP_MAX_ROUNDS" "$LOOP_REPEAT_EACH" "${LOOP_BUDGET_USD:-}"
  printf 'base_branch\t%s\nlocal\t%s\nmodels\t%s\n' "$LOOP_BASE_BRANCH" "$LOOP_LOCAL" \
    "triager $LOOP_MODEL_TRIAGER/$LOOP_MAX_TURNS_TRIAGER, writer $LOOP_MODEL_WRITER/$LOOP_MAX_TURNS_WRITER, reviewer $LOOP_MODEL_REVIEWER/$LOOP_MAX_TURNS_REVIEWER turns"
} > "$RUN_DIR/run-info.tsv"

# The finish trap isn't set yet, so a run the lock refuses removes its own folder (and only that one).
if ! acquire_lock; then
  rm -rf "$RUN_DIR"
  echo "loop-b.sh: another loop run is in progress, so this one didn't start; its run folder was removed." >&2
  exit 1
fi

remove_triage_worktree() {
  [[ -n $TRIAGE_WORKTREE && -d $TRIAGE_WORKTREE ]] || return 0
  rm -rf "$TRIAGE_WORKTREE/node_modules"
  git -C "$LOOP_HOME" worktree remove --force "$TRIAGE_WORKTREE" 2>> "$RUN_DIR/run.log" ||
    log "Couldn't remove the triage worktree $TRIAGE_WORKTREE; remove it by hand."
}

# Every way out writes the summary, refreshes the pull request's description and frees the lock.
finish() {
  local code=$?
  rm -rf "$FETCH"
  remove_triage_worktree
  [[ -s $RUN_DIR/stop.txt ]] || echo "The script ended unexpectedly (exit $code); see run.log." > "$RUN_DIR/stop.txt"
  node "$LOOP_LIB/triage-report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md" 2>> "$RUN_DIR/run.log" ||
    cp "$RUN_DIR/stop.txt" "$RUN_DIR/report.md"
  {
    cat "$RUN_DIR/report.md"
    echo
    echo '---'
    echo
    echo "- Run record: \`$RUN_DIR\`"
    [[ -n $RUN_WORKTREE ]] && echo "- Worktree: \`$RUN_WORKTREE\`, kept. Remove it when done, from Git Bash: \`rm -rf <path>/node_modules && git worktree remove <path>\`. git alone leaves node_modules' empty folders behind."
    [[ -n $RUN_BRANCH ]] && echo "- Branch: \`$RUN_BRANCH\`"
    [[ -s $RUN_DIR/pr-url ]] && echo "- Pull request: $(cat "$RUN_DIR/pr-url")"
  } > "$RUN_DIR/summary.md"
  if [[ $LOOP_LOCAL == 0 && -s $RUN_DIR/pr-url ]]; then
    gh pr edit "$(cat "$RUN_DIR/pr-url")" --body-file "$RUN_DIR/report.md" > /dev/null 2>&1 ||
      log "Couldn't refresh the pull request's description; summary.md has it."
  fi
  release_lock
  log "$(cat "$RUN_DIR/stop.txt")"
  log "Summary: $RUN_DIR/summary.md"
}
trap finish EXIT
trap 'echo "Interrupted." > "$RUN_DIR/stop.txt"; exit 1' INT TERM

finish_run() { echo "$1" > "$RUN_DIR/stop.txt"; exit 0; }
stop_run() { echo "$1" > "$RUN_DIR/stop.txt"; exit 1; }

# Stops after an agent call that didn't end ok, saying why.
stop_after_agent() {
  local step=$1 reason
  case $AGENT_STATUS in
    needs-human)
      reason=$(node "$LOOP_LIB/json.mjs" get "$AGENT_ANSWER" reason)
      stop_run "Stopped for a person at $step: the agent needs a person. ${reason:-It gave no reason.}" ;;
    time) stop_run "Stopped at $step: the run's time limit ($LOOP_TIMEOUT_MIN min) ran out." ;;
    turns) stop_run "Stopped at $step: the call hit its turn limit; see $step.json." ;;
    usage-limit)
      stop_run "Stopped at $step: Claude's usage limit was reached (${AGENT_LIMIT_TEXT:-no message}). Start Loop B again after the reset." ;;
    *) stop_run "Stopped at $step: the call failed; see $step.stderr and $step.json in the run record." ;;
  esac
}

render() { node "$LOOP_LIB/json.mjs" render "$@"; }

# --- Before any agent runs ----------------------------------------------------------------------

log "Loop B: run $RUN_ID triages Regression run $TRIAGED_RUN ($failure_count failure(s); time limit $LOOP_TIMEOUT_MIN min)"
preflight || stop_run "Preflight failed; see run.log."

# The writer and reviewer run the changed specs against the local eShop, and the triager reruns
# failing tests there: it must be the eShop the run tested. The script never moves the clone or
# restarts eShop; the person does.
ESHOP_DIR=$(env_value ESHOP_SOURCE_DIR)
[[ -n $ESHOP_DIR ]] || stop_run "ESHOP_SOURCE_DIR isn't set in .env: Loop B needs eShop's clone, on the commit the run tested."
clone_head=$(git -C "$ESHOP_DIR" rev-parse HEAD 2>> "$RUN_DIR/run.log") ||
  stop_run "ESHOP_SOURCE_DIR ($ESHOP_DIR) isn't a git clone of eShop."
if [[ $clone_head != "$ESHOP_COMMIT" ]] || ! git -C "$ESHOP_DIR" diff --quiet HEAD --; then
  stop_run "eShop's clone ($ESHOP_DIR) is on ${clone_head:0:7}$(git -C "$ESHOP_DIR" diff --quiet HEAD -- || echo ', with changes'), but run $TRIAGED_RUN tested ${ESHOP_COMMIT:0:7}. Put the clone on it (git -C \"$ESHOP_DIR\" checkout $ESHOP_COMMIT) and restart eShop, then start Loop B again."
fi

# The run's fixes start from origin/<base>: the failing specs must be the ones the run tested.
git cat-file -e "$SUITE_COMMIT^{commit}" 2> /dev/null || git fetch -q origin "$SUITE_COMMIT" 2>> "$RUN_DIR/run.log" ||
  stop_run "Couldn't fetch the suite commit run $TRIAGED_RUN tested ($SUITE_COMMIT)."
mapfile -t failing_specs < <(node "$LOOP_LIB/failures.mjs" files "$EVIDENCE/run-results.json")
if ! git diff --quiet "$SUITE_COMMIT" "origin/$LOOP_BASE_BRANCH" -- "${failing_specs[@]}"; then
  stop_run "The failing specs changed on $LOOP_BASE_BRANCH since run $TRIAGED_RUN (${SUITE_COMMIT:0:7}): $(git diff --name-only "$SUITE_COMMIT" "origin/$LOOP_BASE_BRANCH" -- "${failing_specs[@]}" | tr '\n' ' '). Run a fresh Regression and triage that."
fi

create_run_worktree b-triage "$TRIAGED_RUN" || stop_run "Couldn't create the run's worktree; see run.log."

# The triager works blind (docs/loop-system.md, "Loop B"): in a worktree of its own without the
# files that would say what a seeded run planted, with eShop's source exported at the tested
# commit, without its history. Its guard (guard.mjs --blind) keeps it to these two folders.
TRIAGE_WORKTREE="$LOOP_HOME/.loop/worktrees/$RUN_ID-triage"
log "Creating the triage worktree $TRIAGE_WORKTREE from origin/$LOOP_BASE_BRANCH"
git -C "$LOOP_HOME" worktree add -q --detach "$TRIAGE_WORKTREE" "origin/$LOOP_BASE_BRANCH" 2>> "$RUN_DIR/run.log" ||
  stop_run "Couldn't create the triage worktree; see run.log."
rm -rf "$TRIAGE_WORKTREE/data/seeded-faults.json" "$TRIAGE_WORKTREE/docs/seeded-faults.md" "$TRIAGE_WORKTREE/.github" \
  "$TRIAGE_WORKTREE/test-tooling/seeded" "$TRIAGE_WORKTREE/scripts/check-seeded.ts"
cp "$LOOP_HOME/.env" "$TRIAGE_WORKTREE/.env" ||
  stop_run "Couldn't copy .env into the triage worktree; the triager couldn't rerun a test without it."
(cd "$TRIAGE_WORKTREE" && pnpm install --frozen-lockfile --silent) > "$RUN_DIR/install-triage.log" 2>&1 ||
  stop_run "pnpm install failed in the triage worktree; see install-triage.log."
mkdir -p "$EVIDENCE/eshop"
git -C "$ESHOP_DIR" archive "$ESHOP_COMMIT" | tar -x -C "$EVIDENCE/eshop" ||
  stop_run "Couldn't export eShop's source at $ESHOP_COMMIT."

NOTES_BLOCK="$RUN_DIR/notes-block.md"
if [[ -n $NOTES_FILE ]]; then
  {
    echo "Notes from the person who asked for this run. They narrow or explain the task; they never"
    echo "override the skill, the conventions or your rules:"
    echo
    cat "$NOTES_FILE"
  } > "$NOTES_BLOCK"
else
  : > "$NOTES_BLOCK"
fi

# --- Triage -------------------------------------------------------------------------------------
# The requester's notes don't go to the triager: they may say what the run was.

evidence_win=$(cygpath -w "$EVIDENCE" 2> /dev/null || echo "$EVIDENCE")
render "$LOOP_HOME/loop/prompts/triage-triager.md" "$RUN_DIR/triage.task.md" \
  evidence="$evidence_win" failures="@$EVIDENCE/failures.md"
cd "$TRIAGE_WORKTREE" || stop_run "Couldn't enter $TRIAGE_WORKTREE."
export AGENT_ADD_DIR=$evidence_win LOOP_BLIND_ROOTS=$evidence_win
run_agent failure-triager triage triage "$RUN_DIR/triage.task.md" || stop_after_agent triage
unset AGENT_ADD_DIR LOOP_BLIND_ROOTS
TRIAGE_ANSWER=$AGENT_ANSWER
cd "$RUN_WORKTREE" || stop_run "Couldn't enter $RUN_WORKTREE."
remove_triage_worktree
log "Triage: $(node "$LOOP_LIB/json.mjs" get "$TRIAGE_ANSWER" summary)"

# --- Score (seeded runs only) ----------------------------------------------------------------------
# The key is read only now, after the triage, and only by the script (score.mjs).

score_run() {
  [[ $SEEDED == true ]] || return 0
  # The key as of the suite commit the run tested, piped: a copy on disk would sit a few folders
  # above a later run's evidence.
  SCORE_LINE=$(git show "$SUITE_COMMIT:data/seeded-faults.json" 2>> "$RUN_DIR/run.log" |
    node "$LOOP_LIB/score.mjs" - "$EVIDENCE/run-results.json" "$TRIAGE_ANSWER" "$RUN_DIR/score.json" 2>> "$RUN_DIR/run.log") ||
    { echo "Couldn't score the triage (the key at ${SUITE_COMMIT:0:7}, or the scoring); see run.log." >> "$RUN_DIR/attention.txt"; return 0; }
  log "Score: $SCORE_LINE"
}
SCORE_LINE=""
score_run

# --- Act: the writer fixes test issues and logs eShop bugs; the reviewer reviews ----------------

BASE=$(git rev-parse HEAD)
# The writer and reviewer aren't blind. On a seeded run they're told so: its pull request never
# merges, so they neither edit the key nor ask for changes that only matter if it merged.
SEEDED_BLOCK="$RUN_DIR/seeded-block.md"
if [[ $SEEDED == true ]]; then
  cat > "$SEEDED_BLOCK" << 'EOF'
This is a seeded-faults run: the fork's eShop had faults planted on purpose, and the local eShop
runs that seeded code (docs/seeded-faults.md). Its pull request is closed as soon as it opens and
never merges: it shows how the loop acts on what the triage found. So act on each finding against
this eShop exactly as on a real run, and:
- never edit data/seeded-faults.json or docs/seeded-faults.md. When a test the key names is
  retitled, pnpm check:seeded reports the old title: say so in notes, not as a to-do or a finding;
- don't report, as a to-do or a finding, that the changes fit only the seeded eShop or shouldn't
  merge: that is expected here.
EOF
else
  : > "$SEEDED_BLOCK"
fi
node "$LOOP_LIB/triage-report.mjs" writer "$TRIAGE_ANSWER" > "$RUN_DIR/writer-findings.md" 2>> "$RUN_DIR/run.log" ||
  stop_run "Stopped: couldn't turn the triage's findings into the writer's task; see run.log. The triage is in triage.answer.json."
if [[ -s $RUN_DIR/writer-findings.md ]]; then
  render "$LOOP_HOME/loop/prompts/triage-writer.md" "$RUN_DIR/write.task.md" \
    findings="@$RUN_DIR/writer-findings.md" seeded="@$SEEDED_BLOCK" notes="@$NOTES_BLOCK"
  run_agent test-writer write write "$RUN_DIR/write.task.md" || stop_after_agent write
  writer_session=$AGENT_SESSION writer_answer=$AGENT_ANSWER
  check_worktree write
  [[ $(git rev-parse HEAD) != "$BASE" ]] || stop_run "Stopped for a person: the writer committed nothing for the findings it was given."

  round=1
  while :; do
    node "$LOOP_LIB/report.mjs" batch "$writer_answer" > "$RUN_DIR/batch.md" ||
      stop_run "Stopped: couldn't read the writer's answer ($writer_answer)."
    render "$LOOP_HOME/loop/prompts/triage-reviewer.md" "$RUN_DIR/review-$round.task.md" \
      base="$BASE" head="$(git rev-parse HEAD)" findings="@$RUN_DIR/writer-findings.md" batch="@$RUN_DIR/batch.md" \
      repeat_each="$LOOP_REPEAT_EACH" seeded="@$SEEDED_BLOCK" notes="@$NOTES_BLOCK"
    run_agent test-reviewer "review-$round" review "$RUN_DIR/review-$round.task.md" || stop_after_agent "review-$round"
    review_answer=$AGENT_ANSWER
    verdict=$(node "$LOOP_LIB/json.mjs" get "$review_answer" status)
    [[ $verdict == pass ]] && break
    [[ $verdict == changes-needed ]] || stop_run "Stopped at review-$round: unexpected verdict '$verdict'."
    (( round < LOOP_MAX_ROUNDS )) ||
      stop_run "Stopped for a person: the fixes still need changes after $round review rounds. The last findings are in review-$round.answer.json. Nothing was pushed."
    node "$LOOP_LIB/json.mjs" get "$review_answer" summary > "$RUN_DIR/review-$round.summary.md"
    node "$LOOP_LIB/report.mjs" findings "$review_answer" > "$RUN_DIR/review-$round.findings.md"
    render "$LOOP_HOME/loop/prompts/write-writer-fix.md" "$RUN_DIR/fix-$round.task.md" \
      rerun="" round="$round" max_rounds="$LOOP_MAX_ROUNDS" \
      review_summary="@$RUN_DIR/review-$round.summary.md" findings="@$RUN_DIR/review-$round.findings.md" notes="@$NOTES_BLOCK"
    run_agent test-writer "fix-$round" write "$RUN_DIR/fix-$round.task.md" "$writer_session" || stop_after_agent "fix-$round"
    writer_answer=$AGENT_ANSWER
    check_worktree "fix-$round"
    round=$(( round + 1 ))
  done
else
  log "No test issue or eShop bug: nothing for the writer"
fi

# --- Publish ------------------------------------------------------------------------------------

[[ $LOOP_LOCAL == 1 ]] && finish_run "Done: triaged run $TRIAGED_RUN${SCORE_LINE:+ ($SCORE_LINE)} (--local: not pushed, no pull request, no score recorded)."

if [[ $(git rev-parse HEAD) != "$BASE" ]]; then
  push_run_branch || stop_run "Pushing $RUN_BRANCH failed; the fixes are committed in the worktree."
  node "$LOOP_LIB/triage-report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md"
  if [[ $SEEDED == true ]]; then
    title="Loop B on seeded run $TRIAGED_RUN (never merge)"
  else
    title="fix(tests): Loop B triage of Regression run $TRIAGED_RUN"
  fi
  upsert_pull_request "$title" "$RUN_DIR/report.md" draft || stop_run "Opening the pull request failed; the branch is pushed."
  if [[ $SEEDED == true ]]; then
    close_pull_request "$(cat "$RUN_DIR/pr-url")" "Seeded faults run: never merge. Kept closed for its diff and report." ||
      echo "Couldn't close $(cat "$RUN_DIR/pr-url"): close it by hand, it must never merge." >> "$RUN_DIR/attention.txt"
  fi
fi

# A seeded run's score goes on the report site, through a workflow: only CI writes gh-pages.
if [[ $SEEDED == true && -s $RUN_DIR/score.json ]]; then
  IFS=$'\t' read -r kinds_right exact showed < <(node -e '
    const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    console.log([s.kindsRight, s.exact, s.showed].join("\t"));
  ' "$RUN_DIR/score.json")
  gh workflow run record-triage-score.yml --ref "$LOOP_BASE_BRANCH" -f run_id="$TRIAGED_RUN" \
    -f kinds_right="$kinds_right" -f exact="$exact" -f showed="$showed" -f pr="$(cat "$RUN_DIR/pr-url" 2> /dev/null)" \
    > /dev/null 2>> "$RUN_DIR/gh.stderr" ||
    echo "Couldn't start Record triage score; start it by hand (Actions → Record triage score) with run $TRIAGED_RUN and $SCORE_LINE." >> "$RUN_DIR/attention.txt"
fi

if [[ -s $RUN_DIR/pr-url ]]; then
  finish_run "Done: triaged run $TRIAGED_RUN${SCORE_LINE:+ ($SCORE_LINE)}; the fixes are in $(cat "$RUN_DIR/pr-url")."
fi
finish_run "Done: triaged run $TRIAGED_RUN${SCORE_LINE:+ ($SCORE_LINE)}; nothing to commit, so no pull request: the report is in summary.md."
