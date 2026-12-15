#!/usr/bin/env bash
# loop/loop.sh: Loop A's entry script (docs/loop-system.md). Usually started from a launch
# script in .loop/launch/, not typed by hand.
#
#   loop/loop.sh <mode> <module> [options]
#   loop/loop.sh --resume <run id> [options]
#
# Exit codes: 0 the run finished, 1 it stopped for a person, 2 the command was wrong.
set -uo pipefail

# A run lasts up to the time limit and spends money on agents, so only a person starts one, from
# their own terminal. Claude Code sets CLAUDECODE in every command it runs; there's no override.
if [[ -n ${CLAUDECODE:-} ]]; then
  echo "loop.sh: refusing to start from a Claude session. Start loop runs from your own terminal, with the launch script or loop/loop.sh." >&2
  exit 2
fi

source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
source "$LOOP_LIB/preflight.sh"
source "$LOOP_LIB/run-agent.sh"
source "$LOOP_LIB/git.sh"
load_config

usage() {
  cat << 'EOF'
Usage: loop/loop.sh <mode> <module> [options]
       loop/loop.sh --resume <run id> [options]

--resume carries a stopped Write run on from the step that stopped, in the same record, worktree,
branch and pull request, with its options and notes; options given here override them, and the
time limit starts again.

Modes:
  write      Tests for the module's approved rows that are missing one (Write)
  mine       New rows from eShop's source and the running app (Mine)
  harvest    Rows and claims() for existing tests that claim no row (Harvest)

Options (each overrides the setting of the same name in loop/config.sh for this run):
  --rows <ids or patterns>   Only these: ids and globs, comma or space separated. Write: row ids
                             ('ORD-READ-*'). Mine: inventory screens and endpoints
                             ('webapp:/user/*'). Harvest: spec files ('tests/ui/login*')
  --notes <file>             The requester's notes, added to every agent's prompt
  --timeout <minutes>        Time limit for the whole run
  --max-rounds <n>           Review rounds per batch before stopping
  --max-batches <n>          Batches that pass before stopping; 0 = no limit
  --repeat-each <n>          How many times the reviewer runs each changed spec
  --budget-usd <n>           Cost cap per agent call
  --usage-stop-pct <n>       Write: skip a batch when Claude's 5-hour or weekly usage is at or
                             above n%; 0 = don't check
  --base-branch <branch>     Branch the run starts from and opens its pull request against
  --local                    Don't push or open a pull request: commits stay in the run's worktree
EOF
}

fail_usage() {
  echo "$*" >&2
  usage >&2
  exit 2
}

# --- The command line -------------------------------------------------------------------------

[[ ${1:-} == -h || ${1:-} == --help ]] && { usage; exit 0; }

ROWS=- NOTES_FILE="" LOOP_LOCAL=0 RESUME_ID=""
LOOP_RUNS_DIR=${LOOP_RUNS_DIR:-$LOOP_HOME/.loop/runs}

# A --resume the run record says can't be carried on. Nothing has run yet.
refuse_resume() {
  echo "loop.sh: can't resume $RESUME_ID: $*" >&2
  exit 2
}
# A value from the resumed run's run-info.tsv; the last line for a key wins.
resumed_info() { sed -n "s/^$1\t//p" "$LOOP_RUNS_DIR/$RESUME_ID/run-info.tsv" | tail -n 1 | tr -d '\r'; }

if [[ ${1:-} == --resume ]]; then
  [[ -n ${2:-} && ${2:-} != --* ]] || fail_usage "--resume needs a run id."
  RESUME_ID=$2
  shift 2
  resume_dir="$LOOP_RUNS_DIR/$RESUME_ID"
  [[ -f $resume_dir/run-info.tsv ]] || { echo "loop.sh: No run record for $RESUME_ID in $LOOP_RUNS_DIR." >&2; exit 2; }
  [[ $(resumed_info mode) == write ]] ||
    refuse_resume "only Write runs can be resumed; start a new $(resumed_info mode) run instead."
  if [[ -s $resume_dir/stop.txt ]] && grep -q '^Done' "$resume_dir/stop.txt"; then
    refuse_resume "it already finished: $(head -n 1 "$resume_dir/stop.txt")"
  fi
  [[ -s $resume_dir/state.tsv ]] ||
    refuse_resume "its record has no state.tsv (it was started before runs could be resumed); start a new run."
  [[ -d $LOOP_HOME/.loop/worktrees/$RESUME_ID ]] ||
    refuse_resume "its worktree .loop/worktrees/$RESUME_ID is gone."
  # The run's own settings; options given after the run id override them below.
  MODE=write MODULE=$(resumed_info module) ROWS=$(resumed_info rows)
  NOTES_FILE=$(resumed_info notes)
  [[ -n $NOTES_FILE && $NOTES_FILE != /* ]] && NOTES_FILE="$LOOP_HOME/$NOTES_FILE"
  LOOP_TIMEOUT_MIN=$(resumed_info timeout_min) LOOP_MAX_ROUNDS=$(resumed_info max_rounds)
  LOOP_MAX_BATCHES=$(resumed_info max_batches) LOOP_REPEAT_EACH=$(resumed_info repeat_each)
  LOOP_BUDGET_USD=$(resumed_info budget_usd) LOOP_BASE_BRANCH=$(resumed_info base_branch)
  LOOP_LOCAL=$(resumed_info local)
  # Runs from before the usage check have no usage_stop_pct: they get config.sh's.
  pct=$(resumed_info usage_stop_pct)
  [[ -n $pct ]] && LOOP_USAGE_STOP_PCT=$pct
else
  (( $# >= 2 )) || fail_usage "A mode and a module are required."
  MODE=$1 MODULE=$2
  shift 2
fi

need_value() { (( $2 >= 2 )) || fail_usage "$1 needs a value."; }
need_number() { [[ $2 =~ ^[0-9]+$ ]] || fail_usage "$1 takes a whole number, not '$2'."; }
while (( $# )); do
  case $1 in
    --rows) need_value "$1" $#; ROWS=$2; shift 2 ;;
    --notes) need_value "$1" $#; NOTES_FILE=$2; shift 2 ;;
    --timeout) need_value "$1" $#; need_number "$1" "$2"; LOOP_TIMEOUT_MIN=$2; shift 2 ;;
    --max-rounds) need_value "$1" $#; need_number "$1" "$2"; LOOP_MAX_ROUNDS=$2; shift 2 ;;
    --max-batches) need_value "$1" $#; need_number "$1" "$2"; LOOP_MAX_BATCHES=$2; shift 2 ;;
    --repeat-each) need_value "$1" $#; need_number "$1" "$2"; LOOP_REPEAT_EACH=$2; shift 2 ;;
    --budget-usd) need_value "$1" $#; [[ $2 =~ ^[0-9]+(\.[0-9]+)?$ ]] || fail_usage "--budget-usd takes a number."
      LOOP_BUDGET_USD=$2; shift 2 ;;
    --usage-stop-pct) need_value "$1" $#; need_number "$1" "$2"
      (( $2 <= 100 )) || fail_usage "--usage-stop-pct takes 0 to 100."
      LOOP_USAGE_STOP_PCT=$2; shift 2 ;;
    --base-branch) need_value "$1" $#; LOOP_BASE_BRANCH=$2; shift 2 ;;
    --local) LOOP_LOCAL=1; shift ;;
    *) fail_usage "Unknown option: $1" ;;
  esac
done
(( LOOP_TIMEOUT_MIN > 0 && LOOP_MAX_ROUNDS > 0 && LOOP_REPEAT_EACH > 0 )) ||
  fail_usage "--timeout, --max-rounds and --repeat-each must be above 0."

case $MODE in
  write | mine | harvest) ;;
  *) fail_usage "Unknown mode: $MODE" ;;
esac

if ! node -e '
  const ids = require(process.argv[1]).modules.map((m) => m.id);
  if (!ids.includes(process.argv[2])) { console.error(`Unknown module ${process.argv[2]}. Known: ${ids.join(", ")}`); process.exit(1); }
' "$LOOP_HOME/test-tooling/modules.json" "$MODULE"; then
  exit 2
fi

if [[ -n $NOTES_FILE ]]; then
  [[ -f $NOTES_FILE ]] || fail_usage "Notes file not found: $NOTES_FILE"
  NOTES_FILE="$(cd "$(dirname "$NOTES_FILE")" && pwd)/$(basename "$NOTES_FILE")"
fi

# --- The run's record, lock and end -----------------------------------------------------------

if [[ -n $RESUME_ID ]]; then
  # A resume carries on the run's record, branch and worktree; only the time limit starts again.
  RUN_ID=$RESUME_ID RUN_STAMP=${RESUME_ID:0:17}
else
  RUN_STAMP=$(date +%Y-%m-%d-%H%M%S)
  RUN_ID="$RUN_STAMP-$MODE-$MODULE"
fi
RUN_DIR="$LOOP_RUNS_DIR/$RUN_ID"
RUN_BRANCH="" RUN_WORKTREE=""
LOOP_DEADLINE=$(( $(date +%s) + LOOP_TIMEOUT_MIN * 60 ))
mkdir -p "$RUN_DIR"

# The settings this part of the run uses. A resume appends them, so the last value of a key is the
# one in force; run_id, mode, module and started stay the first run's.
run_settings() {
  printf 'timeout_min\t%s\nmax_rounds\t%s\nmax_batches\t%s\nrepeat_each\t%s\nbudget_usd\t%s\n' \
    "$LOOP_TIMEOUT_MIN" "$LOOP_MAX_ROUNDS" "$LOOP_MAX_BATCHES" "$LOOP_REPEAT_EACH" "${LOOP_BUDGET_USD:-}"
  printf 'usage_stop_pct\t%s\n' "$LOOP_USAGE_STOP_PCT"
  printf 'base_branch\t%s\nlocal\t%s\nmodels\t%s\n' "$LOOP_BASE_BRANCH" "$LOOP_LOCAL" \
    "miner $LOOP_MODEL_MINER/$LOOP_MAX_TURNS_MINER, writer $LOOP_MODEL_WRITER/$LOOP_MAX_TURNS_WRITER, reviewer $LOOP_MODEL_REVIEWER/$LOOP_MAX_TURNS_REVIEWER turns"
}
if [[ -z $RESUME_ID ]]; then
  {
    printf 'run_id\t%s\nmode\t%s\nmodule\t%s\nstarted\t%s\nrows\t%s\nnotes\t%s\n' \
      "$RUN_ID" "$MODE" "$MODULE" "$(date '+%Y-%m-%d %H:%M')" "$ROWS" "${NOTES_FILE#"$LOOP_HOME"/}"
    run_settings
  } > "$RUN_DIR/run-info.tsv"
fi

acquire_lock || exit 1

# Only with the lock held, so a resume refused because the run is still going changes nothing:
# the stop being resumed moves to stops.txt, with when it happened (the summary lists them), and
# the settings this part uses are appended.
if [[ -n $RESUME_ID ]]; then
  if [[ -s $RUN_DIR/stop.txt ]]; then
    echo "$(date -r "$RUN_DIR/stop.txt" '+%Y-%m-%d %H:%M') $(tr '\n' ' ' < "$RUN_DIR/stop.txt" | sed 's/ *$//')" >> "$RUN_DIR/stops.txt"
    : > "$RUN_DIR/stop.txt"
  fi
  { printf 'resumed\t%s\n' "$(date '+%Y-%m-%d %H:%M')"; run_settings; } >> "$RUN_DIR/run-info.tsv"
fi

# Every way out writes the summary, refreshes the pull request's description and frees the lock.
finish() {
  local code=$?
  [[ -s $RUN_DIR/stop.txt ]] || echo "The script ended unexpectedly (exit $code); see run.log." > "$RUN_DIR/stop.txt"
  node "$LOOP_LIB/report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md"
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

# Ends the run. finish() writes the rest.
finish_run() { echo "$1" > "$RUN_DIR/stop.txt"; exit 0; }
stop_run() { echo "$1" > "$RUN_DIR/stop.txt"; exit 1; }

# What to do once Claude's usage resets: Write runs resume, Mine and Harvest start again.
after_reset() {
  if [[ $MODE == write ]]; then echo "Resume after the reset: loop/loop.sh --resume $RUN_ID"
  else echo "Start the run again after the reset."; fi
}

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
      stop_run "Stopped at $step: Claude's usage limit was reached (${AGENT_LIMIT_TEXT:-no message}). $(after_reset)" ;;
    *) stop_run "Stopped at $step: the call failed; see $step.stderr and $step.json in the run record." ;;
  esac
}

render() { node "$LOOP_LIB/json.mjs" render "$@"; }

# The coverage report as JSON, for rows.mjs.
coverage_report() {
  pnpm exec tsx scripts/scenarios-report.ts "$MODULE" --json > "$1" 2>> "$RUN_DIR/scenarios-report.stderr" ||
    stop_run "pnpm scenarios:report $MODULE --json failed; see scenarios-report.stderr."
}

# --- Before any agent runs ----------------------------------------------------------------------

RESUME_ENTRY=new-batch
if [[ -n $RESUME_ID ]]; then
  log "Loop A, $MODE, $MODULE: resumed run $RUN_ID (time limit $LOOP_TIMEOUT_MIN min)"
  preflight || stop_run "Preflight failed; see run.log."
  RUN_BRANCH="loop/$MODE-$MODULE-$RUN_STAMP"
  RUN_WORKTREE="$LOOP_HOME/.loop/worktrees/$RUN_ID"
  cd "$RUN_WORKTREE" || stop_run "Couldn't enter $RUN_WORKTREE."
  [[ $(git rev-parse --abbrev-ref HEAD) == "$RUN_BRANCH" ]] ||
    stop_run "Couldn't resume: the worktree is on $(git rev-parse --abbrev-ref HEAD), not $RUN_BRANCH."
  RESUME_ENTRY=$(node "$LOOP_LIB/state.mjs" next "$RUN_DIR/state.tsv" 2>> "$RUN_DIR/run.log") ||
    stop_run "Couldn't resume: state.tsv names a step this script doesn't know; see run.log."
  log "Resuming batch $(node "$LOOP_LIB/state.mjs" get "$RUN_DIR/state.tsv" batch) at: $RESUME_ENTRY"
  # A new batch reads the usage itself; a resume into the middle of one reads it here, so it
  # doesn't start a call the limit would refuse.
  if [[ $RESUME_ENTRY != new-batch ]]; then
    usage_gate resume || stop_run "Stopped before resuming: $USAGE_STOP. $(after_reset)"
  fi
else
  log "Loop A, $MODE, $MODULE: run $RUN_ID (time limit $LOOP_TIMEOUT_MIN min)"
  preflight || stop_run "Preflight failed; see run.log."
  create_run_worktree "$MODE" "$MODULE" || stop_run "Couldn't create the run's worktree; see run.log."
  cd "$RUN_WORKTREE" || stop_run "Couldn't enter $RUN_WORKTREE."
  # From here a Write run can be resumed: even a stop before batch 1 leaves a state.tsv.
  if [[ $MODE == write ]]; then node "$LOOP_LIB/state.mjs" set "$RUN_DIR/state.tsv" batch=0 passed=0; fi
fi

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

# --- Write: tests for approved rows ---------------------------------------------------------------

# The run's place in state.tsv (state.mjs), so `--resume` can carry it on from the step that stopped.
state_set() { node "$LOOP_LIB/state.mjs" set "$RUN_DIR/state.tsv" "$@"; }
state_get() { node "$LOOP_LIB/state.mjs" get "$RUN_DIR/state.tsv" "$1"; }

# The line a resumed fix or nit round's prompt starts with. Those rounds resume the writer's
# session, which remembers the cut-off attempt's edits; the reset before the round undid them.
rerun_note() {
  echo "Your previous attempt at this round was cut off (the run stopped and was resumed). The worktree was reset to $(git rev-parse --short HEAD), so none of that attempt's edits or commits exist any more: start the round again from the files as they are now."
}

# Reviews batch $1 from commit $2 until it passes; a fix round resumes the writer's session ($4).
# Starts at review round $5 (default 1); with $6 set, starts with that round's fix instead, for a
# resume after review round $5 asked for changes. Leaves the passing review in state (review_answer).
review_batch() {
  local n=$1 base=$2 writer_answer=$3 writer_session=$4 round=${5:-1} fix_first=${6:-} verdict review_answer rerun=""
  while :; do
    if [[ -n $fix_first ]]; then
      review_answer=$(state_get review_answer) rerun="$(rerun_note)"$'\n\n'
      fix_first=""
    else
      node "$LOOP_LIB/report.mjs" batch "$writer_answer" > "$RUN_DIR/batch-$n.md"
      render "$LOOP_HOME/loop/prompts/write-reviewer.md" "$RUN_DIR/batch-$n-review-$round.task.md" \
        module="$MODULE" base="$base" head="$(git rev-parse HEAD)" batch="@$RUN_DIR/batch-$n.md" \
        repeat_each="$LOOP_REPEAT_EACH" notes="@$NOTES_BLOCK"
      run_agent test-reviewer "batch-$n-review-$round" review "$RUN_DIR/batch-$n-review-$round.task.md" ||
        stop_after_agent "batch-$n-review-$round"
      review_answer=$AGENT_ANSWER
      verdict=$(node "$LOOP_LIB/json.mjs" get "$review_answer" status)
      case $verdict in
        pass | changes-needed)
          state_set "step=review-$round:$verdict" "review_answer=$review_answer" "review_head=$(git rev-parse HEAD)" ;;
        *) stop_run "Stopped at batch-$n-review-$round: unexpected verdict '$verdict'." ;;
      esac
      [[ $verdict == pass ]] && return 0
    fi
    if (( round >= LOOP_MAX_ROUNDS )); then
      echo "stopped: changes still needed after $round review rounds" > "$RUN_DIR/batch-$n.outcome"
      stop_run "Stopped for a person: batch $n still needs changes after $round review rounds. The last findings are in batch-$n-review-$round.answer.json."
    fi
    node "$LOOP_LIB/json.mjs" get "$review_answer" summary > "$RUN_DIR/batch-$n-review-$round.summary.md"
    node "$LOOP_LIB/report.mjs" findings "$review_answer" > "$RUN_DIR/batch-$n-review-$round.findings.md"
    render "$LOOP_HOME/loop/prompts/write-writer-fix.md" "$RUN_DIR/batch-$n-fix-$round.task.md" \
      rerun="$rerun" round="$round" max_rounds="$LOOP_MAX_ROUNDS" \
      review_summary="@$RUN_DIR/batch-$n-review-$round.summary.md" \
      findings="@$RUN_DIR/batch-$n-review-$round.findings.md" notes="@$NOTES_BLOCK"
    run_agent test-writer "batch-$n-fix-$round" write "$RUN_DIR/batch-$n-fix-$round.task.md" "$writer_session" ||
      stop_after_agent "batch-$n-fix-$round"
    rerun=""
    writer_answer=$AGENT_ANSWER
    node "$LOOP_LIB/report.mjs" set-aside "$writer_answer" >> "$RUN_DIR/set-aside.txt"
    check_worktree "batch-$n-fix-$round"
    state_set "step=fix-$round" "writer_answer=$writer_answer"
    round=$(( round + 1 ))
  done
}

# Drops the nit round's commits for batch $1, back to commit $2, and says why ($3). The batch is
# then pushed as it passed review, with the original nits listed for the person merging.
drop_nit_fixes() {
  local n=$1 before=$2 why=$3
  git reset -q --hard "$before"
  check_worktree "batch-$n-nits"
  echo "dropped: $why" > "$RUN_DIR/batch-$n-nits.outcome"
  log "Batch $n: nit fixes dropped: $why"
}

# After batch $1 passes review with nits (review answer $3), one round to fix them: the writer's
# session ($2) fixes or disputes each, and a review scoped to those commits checks them. The
# commits stay only if the checks and that review pass; nothing in this round stops the run, except
# Claude's usage limit, which stops it where a resume picks the round up. $4 = nits-review starts
# at the nits' review, for a resume after the writer's part finished.
nit_round() {
  local n=$1 writer_session=$2 passed_review=$3 start=${4:-nits} rerun=${5:-} before after nit_answer verdict
  node "$LOOP_LIB/report.mjs" nits "$passed_review" > "$RUN_DIR/batch-$n-nits.findings.md"
  [[ -s $RUN_DIR/batch-$n-nits.findings.md ]] || return 0

  if [[ $start == nits-review ]]; then
    before=$(state_get nits_before) nit_answer=$(state_get nits_answer)
    log "Batch $n: nit round, from its review"
  else
    before=$(git rev-parse HEAD)
    state_set "nits_before=$before"
    log "Batch $n: nit round"
    render "$LOOP_HOME/loop/prompts/write-writer-nits.md" "$RUN_DIR/batch-$n-nits.task.md" \
      rerun="$rerun" findings="@$RUN_DIR/batch-$n-nits.findings.md" repeat_each="$LOOP_REPEAT_EACH" notes="@$NOTES_BLOCK"
    if ! run_agent test-writer "batch-$n-nits" write "$RUN_DIR/batch-$n-nits.task.md" "$writer_session"; then
      # Out of quota is a pause, not a verdict on the nits: stop where a resume can pick them up.
      [[ $AGENT_STATUS == usage-limit ]] && stop_after_agent "batch-$n-nits"
      drop_nit_fixes "$n" "$before" "the writer's call ended with status $AGENT_STATUS"
      return 0
    fi
    nit_answer=$AGENT_ANSWER
    check_worktree "batch-$n-nits"
    state_set "step=nits" "nits_answer=$nit_answer"
  fi
  after=$(git rev-parse HEAD)
  if [[ $after == "$before" ]]; then
    echo "all disputed" > "$RUN_DIR/batch-$n-nits.outcome"
    log "Batch $n: the writer disputed every nit"
    return 0
  fi
  if ! { pnpm -s typecheck && pnpm -s check:scenarios && pnpm -s check:tags; } > "$RUN_DIR/batch-$n-nits.checks.log" 2>&1; then
    drop_nit_fixes "$n" "$before" "typecheck, check:scenarios or check:tags failed after them (batch-$n-nits.checks.log)"
    return 0
  fi

  node "$LOOP_LIB/report.mjs" disputed "$nit_answer" > "$RUN_DIR/batch-$n-nits.disputed.md"
  render "$LOOP_HOME/loop/prompts/write-reviewer-nits.md" "$RUN_DIR/batch-$n-nits-review.task.md" \
    n="$n" module="$MODULE" base="$before" head="$after" \
    findings="@$RUN_DIR/batch-$n-nits.findings.md" disputed="@$RUN_DIR/batch-$n-nits.disputed.md" \
    repeat_each="$LOOP_REPEAT_EACH" notes="@$NOTES_BLOCK"
  if ! run_agent test-reviewer "batch-$n-nits-review" review "$RUN_DIR/batch-$n-nits-review.task.md"; then
    [[ $AGENT_STATUS == usage-limit ]] && stop_after_agent "batch-$n-nits-review"
    drop_nit_fixes "$n" "$before" "the nit review's call ended with status $AGENT_STATUS"
    return 0
  fi
  verdict=$(node "$LOOP_LIB/json.mjs" get "$AGENT_ANSWER" status)
  if [[ $verdict == pass ]]; then
    echo "fixed" > "$RUN_DIR/batch-$n-nits.outcome"
    log "Batch $n: nit fixes passed their review"
  else
    drop_nit_fixes "$n" "$before" "the nit review's verdict was $verdict (batch-$n-nits-review.answer.json)"
  fi
}

# Runs batch $1 from step $2, a state.mjs `next` line: write (a new batch), rewrite, review <r>,
# fix <r>, nits, nits-review or finish. Every step but the first starts from what state.tsv says,
# and a step a stop cut off starts again from the commit it started from. Returns 0 when the batch
# is pushed or set aside; stops the run otherwise. Counts passed batches in write_mode's `passed`.
run_batch() {
  local n=$1 entry=$2 base writer_session writer_answer aside head round done_before done_after rerun=""
  base=$(state_get base)
  done_before=$(node "$LOOP_LIB/rows.mjs" done "$RUN_DIR/coverage-before-$n.json")

  if [[ $entry == write || $entry == rewrite ]]; then
    if [[ $entry == rewrite ]]; then
      log "Batch $n: the writer's first pass was cut off; writing the batch again from $base"
      git reset -q --hard "$base"
      check_worktree "batch-$n-rewrite"
    fi
    state_set "step=write-started"
    render "$LOOP_HOME/loop/prompts/write-writer.md" "$RUN_DIR/batch-$n-write.task.md" \
      module="$MODULE" rows="@$RUN_DIR/batch-$n.rows.md" notes="@$NOTES_BLOCK"
    run_agent test-writer "batch-$n-write" write "$RUN_DIR/batch-$n-write.task.md" || stop_after_agent "batch-$n-write"
    writer_session=$AGENT_SESSION writer_answer=$AGENT_ANSWER
    aside=$(node "$LOOP_LIB/report.mjs" set-aside "$writer_answer")
    [[ -n $aside ]] && echo "$aside" >> "$RUN_DIR/set-aside.txt"
    check_worktree "batch-$n-write"

    head=$(git rev-parse HEAD)
    if [[ $head == "$base" ]]; then
      if [[ -n $aside ]]; then
        echo "nothing committed; rows set aside" > "$RUN_DIR/batch-$n.outcome"
        log "Batch $n: no commit; the writer set aside $(echo "$aside" | wc -l) row(s)"
        state_set "step=pushed"
        return 0
      fi
      echo "stopped: nothing committed" > "$RUN_DIR/batch-$n.outcome"
      stop_run "Stopped for a person: batch $n committed nothing and set no row aside."
    fi
    state_set "step=write" "writer_session=$writer_session" "writer_answer=$writer_answer"
    entry="review 1"
  else
    writer_session=$(state_get writer_session) writer_answer=$(state_get writer_answer)
    log "Batch $n: resuming at $entry"
  fi

  case $entry in
    "review "*)
      review_batch "$n" "$base" "$writer_answer" "$writer_session" "${entry#review }"
      entry=nits ;;
    "fix "*)
      # The fix round may have been cut off halfway: start it from the commit its review saw.
      git reset -q --hard "$(state_get review_head)"
      check_worktree "batch-$n-fix-${entry#fix }"
      review_batch "$n" "$base" "$writer_answer" "$writer_session" "${entry#fix }" fix
      entry=nits ;;
  esac
  case $entry in
    nits)
      git reset -q --hard "$(state_get review_head)"
      check_worktree "batch-$n-nits"
      # Only a resume that starts at the nit round reruns it; a batch reaching it from its review doesn't.
      [[ $2 == nits ]] && rerun="$(rerun_note)"$'\n\n'
      nit_round "$n" "$writer_session" "$(state_get review_answer)" nits "$rerun" ;;
    nits-review)
      nit_round "$n" "$writer_session" "$(state_get review_answer)" nits-review ;;
  esac
  state_set "step=nits-review"

  coverage_report "$RUN_DIR/coverage-after-$n.json"
  done_after=$(node "$LOOP_LIB/rows.mjs" done "$RUN_DIR/coverage-after-$n.json")
  if (( done_after <= done_before )); then
    echo "stopped: passed review but claimed no new row" > "$RUN_DIR/batch-$n.outcome"
    stop_run "Stopped for a person: batch $n passed review but claimed no new row, so the run isn't making progress. It wasn't pushed."
  fi
  echo "passed" > "$RUN_DIR/batch-$n.outcome"
  passed=$(( passed + 1 ))

  push_run_branch || stop_run "Pushing $RUN_BRANCH failed; batch $n is committed in the worktree."
  node "$LOOP_LIB/report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md"
  upsert_pull_request "test($MODULE): tests from Loop A, Write ($RUN_STAMP)" "$RUN_DIR/report.md" ||
    stop_run "Opening or updating the pull request failed; batch $n is pushed."
  state_set "step=pushed" "passed=$passed"
}

# Writes batches until no row is missing, a limit is reached or a batch stops for a person.
# $1 is where to start, a state.mjs `next` line: new-batch for a new run, anything else carries a
# resumed run's last batch on first.
write_mode() {
  local entry=${1:-new-batch} n passed count next
  n=$(state_get batch) passed=$(state_get passed)
  n=${n:-0} passed=${passed:-0}
  if [[ $entry != new-batch ]]; then
    run_batch "$n" "$entry"
  fi
  while :; do
    next=$(( n + 1 ))
    coverage_report "$RUN_DIR/coverage-before-$next.json"
    count=$(node "$LOOP_LIB/rows.mjs" missing "$RUN_DIR/coverage-before-$next.json" "$ROWS" \
      "$RUN_DIR/set-aside.txt" "$RUN_DIR/batch-$next.rows.md")
    if (( count == 0 )); then
      local aside_total=0
      [[ -s $RUN_DIR/set-aside.txt ]] && aside_total=$(sort -u "$RUN_DIR/set-aside.txt" | grep -c .)
      if (( aside_total > 0 )); then
        finish_run "Done: every row this run asked for has a test or was set aside ($aside_total set aside; see Needs attention). $passed batch(es) passed review."
      fi
      finish_run "Done: no row this run asked for is missing a test. $passed batch(es) passed review."
    fi
    if (( LOOP_MAX_BATCHES > 0 && passed >= LOOP_MAX_BATCHES )); then
      finish_run "Done: $passed batch(es) passed review, the --max-batches limit; $count row(s) still missing."
    fi
    # A batch started near the limit would likely stop halfway; stop cleanly between batches.
    usage_gate "batch-$next" || stop_run "Stopped before batch $next: $USAGE_STOP. $(after_reset)"
    n=$next
    state_set "batch=$n" "base=$(git rev-parse HEAD)"
    log "Batch $n: $count row(s) still missing"
    run_batch "$n" write
  done
}

# --- Mine and Harvest: new rows -------------------------------------------------------------------

# Runs the checks the run makes before pushing a miner's commits from $1 on. Writes what it ran
# to checks.txt and the problems to $2; returns 1 when there is one.
check_mined() {
  local base=$1 problems=$2 out
  : > "$problems"
  : > "$RUN_DIR/checks.txt"
  if out=$(node "$LOOP_LIB/scope.mjs" "$MODE" "$base"); then
    echo "Only the files $MODE may change were changed." >> "$RUN_DIR/checks.txt"
  else
    echo "Files changed outside what $MODE may change:" >> "$RUN_DIR/checks.txt"
    { echo "Files changed outside what $MODE may change:"; echo "$out" | sed 's/^/- /'; echo; } >> "$problems"
  fi
  if out=$(pnpm -s check:scenarios 2>&1); then
    echo "\`pnpm check:scenarios\`: $(echo "$out" | tail -n 1)" >> "$RUN_DIR/checks.txt"
  else
    echo "\`pnpm check:scenarios\`: failed" >> "$RUN_DIR/checks.txt"
    { echo '`pnpm check:scenarios` failed:'; echo '```'; echo "$out" | head -n 60; echo '```'; echo; } >> "$problems"
  fi
  if out=$(pnpm -s check:tags 2>&1); then
    echo "\`pnpm check:tags\`: $(echo "$out" | tail -n 1)" >> "$RUN_DIR/checks.txt"
  else
    echo "\`pnpm check:tags\`: failed" >> "$RUN_DIR/checks.txt"
    { echo '`pnpm check:tags` failed:'; echo '```'; echo "$out" | head -n 60; echo '```'; echo; } >> "$problems"
  fi
  if [[ $MODE == harvest ]]; then
    if out=$(pnpm -s typecheck 2>&1); then
      echo "\`pnpm typecheck\`: 0 errors" >> "$RUN_DIR/checks.txt"
    else
      echo "\`pnpm typecheck\`: failed" >> "$RUN_DIR/checks.txt"
      { echo '`pnpm typecheck` failed:'; echo '```'; echo "$out" | head -n 40; echo '```'; echo; } >> "$problems"
    fi
  fi
  [[ ! -s $problems ]]
}

# Mine: regenerates the inventory from eShop's source before the miner starts, so new pages and
# endpoints reach it as unnamed items. A change is committed by the script, on its own; what it
# added, removed or moved goes in inventory.md for the prompt and the pull request. When it can't
# be regenerated (a new page that belongs to no module, say), mining uses the committed inventory
# and the run reports why.
refresh_inventory() {
  local inv=test-tooling/inventory out
  cp "$inv/screens.json" "$RUN_DIR/screens-before.json"
  cp "$inv/endpoints.json" "$RUN_DIR/endpoints-before.json"
  if ! out=$(pnpm -s inventory:generate 2>&1); then
    {
      echo "The inventory couldn't be regenerated, so mining used the one on the base branch. \`pnpm inventory:generate\` said:"
      echo
      echo '```'
      echo "$out" | head -n 30
      echo '```'
    } > "$RUN_DIR/inventory.md"
    echo "The inventory couldn't be regenerated (see Inventory). A new page, endpoint or controller may belong to no module in test-tooling/modules.json, or a new eShop project may be missing from test-tooling/inventory/services.json." \
      >> "$RUN_DIR/attention.txt"
    git checkout -q -- "$inv" 2> /dev/null
    log "Inventory: couldn't regenerate it; mining uses the committed one"
    return 0
  fi
  # Warnings don't stop the inventory being written (an eShop project services.json doesn't list
  # yet, say), so they're repeated in every Mine pull request until someone deals with them.
  echo "$out" | sed -n 's/^WARN *//p' > "$RUN_DIR/inventory-warnings.txt"
  if [[ -s $RUN_DIR/inventory-warnings.txt ]]; then
    echo "\`pnpm inventory:generate\` warned (see Inventory): $(grep -c . "$RUN_DIR/inventory-warnings.txt") warning(s) to deal with in test-tooling/." \
      >> "$RUN_DIR/attention.txt"
  fi
  {
    node "$LOOP_LIB/inventory.mjs" diff screen "$RUN_DIR/screens-before.json" "$inv/screens.json"
    node "$LOOP_LIB/inventory.mjs" diff endpoint "$RUN_DIR/endpoints-before.json" "$inv/endpoints.json"
  } > "$RUN_DIR/inventory-changes.md"
  if [[ -z $(git status --porcelain -- "$inv") ]]; then
    echo "The inventory matched eShop's source: no screen or endpoint added, removed or moved." > "$RUN_DIR/inventory.md"
    add_inventory_warnings
    log "Inventory: up to date"
    return 0
  fi
  git add -- "$inv" && git commit -q -m "chore(inventory): regenerate from eShop's source for the $MODULE mining run" ||
    stop_run "Couldn't commit the regenerated inventory."
  if [[ -s $RUN_DIR/inventory-changes.md ]]; then
    { echo "The run regenerated the inventory from eShop's source and committed it on its own:"; echo
      cat "$RUN_DIR/inventory-changes.md"; } > "$RUN_DIR/inventory.md"
  else
    echo "The run regenerated the inventory and committed it on its own: no screen or endpoint was added, removed or moved; only details such as source lines changed." \
      > "$RUN_DIR/inventory.md"
  fi
  add_inventory_warnings
  log "Inventory: regenerated and committed ($(grep -c . "$RUN_DIR/inventory-changes.md") item(s) added, removed or moved)"
}

# Adds the generator's warnings, if any, to the Inventory section (inventory.md).
add_inventory_warnings() {
  [[ -s $RUN_DIR/inventory-warnings.txt ]] || return 0
  { echo; echo "\`pnpm inventory:generate\` warned:"; echo
    sed 's/^/- /' "$RUN_DIR/inventory-warnings.txt"; } >> "$RUN_DIR/inventory.md"
}

mine_mode() {
  local count base
  # Logged for the record only: Mine and Harvest are one miner call, so there's no batch to skip.
  usage_gate start || log "$USAGE_STOP; going on, since this mode has no batches to skip."
  [[ $MODE == mine ]] && refresh_inventory
  coverage_report "$RUN_DIR/coverage-before.json"
  if [[ $MODE == mine ]]; then
    count=$(node "$LOOP_LIB/rows.mjs" unnamed "$RUN_DIR/coverage-before.json" "$ROWS" "$RUN_DIR/items.md")
    # An empty list doesn't end a Mine run: a named screen can still have behaviour no row states.
    [[ $count == 0 ]] && echo "(none: every inventory item the run asked for is named by a row)" > "$RUN_DIR/items.md"
    log "Mine: $count inventory item(s) no row names yet"
  else
    pnpm exec tsx scripts/scenarios-report.ts --unclaimed --json > "$RUN_DIR/unclaimed.json" 2>> "$RUN_DIR/scenarios-report.stderr" ||
      stop_run "pnpm scenarios:report --unclaimed --json failed; see scenarios-report.stderr."
    count=$(node "$LOOP_LIB/rows.mjs" unclaimed "$RUN_DIR/unclaimed.json" "$ROWS" "$RUN_DIR/items.md" 2>> "$RUN_DIR/run.log") ||
      stop_run "Couldn't list the tests that claim no row; see run.log."
    (( count > 0 )) || finish_run "Done: no test the run asked for is without claims()."
    log "Harvest: $count test(s) claim no row"
  fi

  base=$(git rev-parse HEAD)
  local -a extra=()
  [[ $MODE == mine ]] && extra=(inventory="@$RUN_DIR/inventory.md")
  render "$LOOP_HOME/loop/prompts/$MODE-miner.md" "$RUN_DIR/$MODE.task.md" \
    module="$MODULE" items="@$RUN_DIR/items.md" notes="@$NOTES_BLOCK" "${extra[@]}"
  run_agent scenario-miner "$MODE" mine "$RUN_DIR/$MODE.task.md" || stop_after_agent "$MODE"
  local session=$AGENT_SESSION
  check_worktree "$MODE"
  if [[ $(git rev-parse HEAD) == "$base" ]]; then
    # The regenerated inventory is worth a pull request on its own.
    [[ $(git rev-parse HEAD) != $(git rev-parse "origin/$LOOP_BASE_BRANCH") ]] ||
      finish_run "Done: the miner committed nothing; its answer says why."
    log "$MODE: the miner committed nothing; the regenerated inventory goes to a pull request on its own"
    echo "The miner added no rows; this pull request only updates the inventory." >> "$RUN_DIR/notes.txt"
    push_run_branch || stop_run "Pushing $RUN_BRANCH failed; the inventory is committed in the worktree."
    node "$LOOP_LIB/report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md"
    upsert_pull_request "chore(inventory): regenerate from eShop's source ($RUN_STAMP)" "$RUN_DIR/report.md" ||
      stop_run "Opening the pull request failed; the branch is pushed."
    finish_run "Done: the miner committed nothing; the regenerated inventory$( [[ $LOOP_LOCAL == 1 ]] && echo ' is committed (--local: not pushed)' || echo ' is in the pull request')."
  fi

  if ! check_mined "$base" "$RUN_DIR/problems.md"; then
    log "$MODE: the run's checks found problems; resuming the miner once"
    render "$LOOP_HOME/loop/prompts/mine-miner-fix.md" "$RUN_DIR/$MODE-fix.task.md" \
      problems="@$RUN_DIR/problems.md" notes="@$NOTES_BLOCK"
    run_agent scenario-miner "$MODE-fix" mine "$RUN_DIR/$MODE-fix.task.md" "$session" || stop_after_agent "$MODE-fix"
    check_worktree "$MODE-fix"
    check_mined "$base" "$RUN_DIR/problems.md" ||
      stop_run "Stopped for a person: the miner's commits still fail the run's checks after one fix round; see problems.md. Nothing was pushed."
  fi

  push_run_branch || stop_run "Pushing $RUN_BRANCH failed; the rows are committed in the worktree."
  node "$LOOP_LIB/report.mjs" body "$RUN_DIR" "$RUN_DIR/report.md"
  local what="rows"
  [[ $MODE == harvest ]] && what="rows and claims"
  upsert_pull_request "catalog($MODULE): $what from Loop A, ${MODE^} ($RUN_STAMP)" "$RUN_DIR/report.md" ||
    stop_run "Opening the pull request failed; the branch is pushed."
  finish_run "Done: the $what passed the run's checks$( [[ $LOOP_LOCAL == 1 ]] && echo ' (--local: not pushed)' || echo ' and are in the pull request')."
}

case $MODE in
  write) write_mode "$RESUME_ENTRY" ;;
  mine | harvest) mine_mode ;;
esac
