# loop/lib/run-agent.sh: one headless call to one of the loop's agents
# (docs/loop-system.md, "The agent call"). Source common.sh and load the config first.
#
#   run_agent <agent> <step> <schema> <prompt-file> [session-to-resume]
#
# Runs in the current folder (the run's worktree), as <agent>, with the prompt in <prompt-file>
# after the agent's skill command, and asks for an answer matching loop/schemas/<schema>.json.
# Saves to $RUN_DIR: <step>.prompt.md, <step>.json (the raw result), <step>.stderr,
# <step>.answer.json (the agent's answer), and one line in steps.tsv.
# Sets:
#   AGENT_STATUS   ok | needs-human | time | turns | usage-limit | failed
#   AGENT_LIMIT_TEXT  with usage-limit, Claude's message ("You've hit your 5-hour limit · resets …")
#   AGENT_SESSION  the session id, to resume it later
#   AGENT_ANSWER   the path of <step>.answer.json
# Reads AGENT_ADD_DIR, when set: the folder to add instead of eShop's clone (ESHOP_SOURCE_DIR).
# Returns 0 when AGENT_STATUS is ok, 1 otherwise.

# The skill each agent's prompt starts with, and its settings in loop/config.sh.
agent_skill() {
  case $1 in
    scenario-miner) echo test-scenario-discovery ;;
    test-writer) echo test-writer ;;
    test-reviewer) echo test-reviewer ;;
    failure-triager) echo failure-triage ;;
    *) return 1 ;;
  esac
}
agent_setting() { # agent_setting <agent> MODEL|MAX_TURNS
  local role
  case $1 in
    scenario-miner) role=MINER ;;
    test-writer) role=WRITER ;;
    test-reviewer) role=REVIEWER ;;
    failure-triager) role=TRIAGER ;;
  esac
  local name="LOOP_${2}_${role}"
  echo "${!name}"
}
# Agents that drive the browser get the Playwright MCP server.
agent_uses_browser() { [[ $1 == scenario-miner || $1 == test-writer ]]; }

run_agent() {
  local agent=$1 step=$2 schema=$3 prompt_file=$4 resume=${5:-}
  AGENT_STATUS=failed AGENT_LIMIT_TEXT=""
  AGENT_ANSWER="$RUN_DIR/$step.answer.json"

  local skill
  if ! skill=$(agent_skill "$agent"); then
    log "run_agent: unknown agent $agent"
    return 1
  fi

  local left
  left=$(seconds_left)
  if (( left < 60 )); then
    AGENT_STATUS=time
    log "$step: not started, the run's time is up"
    return 1
  fi

  AGENT_SESSION=${resume:-$(new_uuid)}
  local prompt
  prompt="/$skill $(cat "$prompt_file")"
  printf '%s\n' "$prompt" > "$RUN_DIR/$step.prompt.md"

  local -a args=(
    -p
    --agent "$agent"
    --settings "loop/permissions/$agent.json"
    --setting-sources project
    --output-format json
    --json-schema "$(cat "$LOOP_HOME/loop/schemas/$schema.json")"
    --permission-mode dontAsk
    --permission-prompts none
    --model "$(agent_setting "$agent" MODEL)"
    --max-turns "$(agent_setting "$agent" MAX_TURNS)"
  )
  if [[ -n $resume ]]; then args+=(--resume "$resume"); else args+=(--session-id "$AGENT_SESSION"); fi
  # The folder the agent may read besides its checkout: eShop's clone, or AGENT_ADD_DIR when the
  # caller sets one instead (Loop B's triager reads the run's evidence, with eShop's source in it
  # and no git history). The read-only check below applies only to the clone.
  local eshop_dir=""
  if [[ -n ${AGENT_ADD_DIR:-} ]]; then
    args+=(--add-dir "$AGENT_ADD_DIR")
  else
    eshop_dir=$(env_value ESHOP_SOURCE_DIR)
    if [[ -n $eshop_dir ]]; then args+=(--add-dir "$eshop_dir"); fi
  fi
  if agent_uses_browser "$agent"; then args+=(--mcp-config .mcp.json --strict-mcp-config); fi
  if [[ -n ${LOOP_BUDGET_USD:-} ]]; then args+=(--max-budget-usd "$LOOP_BUDGET_USD"); fi

  # eShop's clone is read-only: its status before the call, to compare after.
  local eshop_before=""
  if [[ -n $eshop_dir ]]; then eshop_before=$(git -C "$eshop_dir" status --porcelain --ignored 2>&1); fi

  log "$step: $agent started (session $AGENT_SESSION, ${left}s left in the run)"
  local started=$SECONDS code=0
  # The shell goes back to the checkout after every command, so a cd into eShop's clone to read
  # code can't leave the next command (pnpm) running there.
  CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1 \
    timeout "${left}s" claude "${args[@]}" -- "$prompt" \
    > "$RUN_DIR/$step.json" 2> "$RUN_DIR/$step.stderr" || code=$?

  local subtype is_error answer_status cost turns denied api_error
  IFS=$'\t' read -r subtype is_error answer_status cost turns denied api_error \
    < <(node "$LOOP_LIB/json.mjs" result "$RUN_DIR/$step.json" "$AGENT_ANSWER")

  if [[ $api_error == usage_limit_reached ]]; then
    AGENT_STATUS=usage-limit
    AGENT_LIMIT_TEXT=$(node "$LOOP_LIB/json.mjs" get "$RUN_DIR/$step.json" result)
  elif (( code == 124 )); then
    AGENT_STATUS=time
  elif [[ $subtype == error_max_turns ]]; then
    AGENT_STATUS=turns
  elif (( code == 0 )) && [[ $subtype == success && $is_error == false && -f $AGENT_ANSWER ]]; then
    if [[ $answer_status == needs-human ]]; then AGENT_STATUS=needs-human; else AGENT_STATUS=ok; fi
  else
    AGENT_STATUS=failed
  fi
  if [[ -n $eshop_dir ]] && [[ $(git -C "$eshop_dir" status --porcelain --ignored 2>&1) != "$eshop_before" ]]; then
    AGENT_STATUS=failed
    log "$step: eShop's clone ($eshop_dir) changed during the call; it must stay read-only. Compare: git -C \"$eshop_dir\" status --ignored"
  fi

  local took=$(( SECONDS - started ))
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$step" "$agent" "$AGENT_SESSION" "$AGENT_STATUS" "$answer_status" "$cost" "$turns" "$took" "$denied" \
    >> "$RUN_DIR/steps.tsv"
  log "$step: $AGENT_STATUS (answer: $answer_status, \$$cost, $turns turns, ${took}s, $denied refused calls; exit $code)"
  [[ $AGENT_STATUS == ok ]]
}

# Reads Claude's usage with a headless /usage (free: it runs no model) and logs it. Returns 1,
# with USAGE_STOP saying which window and when it resets, when the 5-hour or the weekly window is
# at or above LOOP_USAGE_STOP_PCT; returns 0 when it's below, the check is off (0) or the text
# can't be read (usage.mjs prints only clear readings).
#   usage_gate <label>   label names the record files: usage-<label>.json
usage_gate() {
  local label=$1 window pct resets readings="" over=""
  local file="$RUN_DIR/usage-$label.json"
  USAGE_STOP=""
  (( LOOP_USAGE_STOP_PCT > 0 )) || return 0
  # MSYS_NO_PATHCONV: Git Bash would otherwise turn "/usage" into a Windows path.
  MSYS_NO_PATHCONV=1 timeout 60 claude -p "/usage" --output-format json \
    > "$file" 2> "$RUN_DIR/usage-$label.stderr" || true
  while IFS=$'\t' read -r window pct resets; do
    [[ -n $window ]] || continue
    readings+="${readings:+, }$window $pct% (resets $resets)"
    if [[ -z $over ]] && (( pct >= LOOP_USAGE_STOP_PCT )); then
      over="$window usage is at $pct% (limit $LOOP_USAGE_STOP_PCT%), resets $resets"
    fi
  done < <(node "$LOOP_LIB/usage.mjs" parse "$file")
  if [[ -n $readings ]]; then
    log "Claude usage ($label): $readings"
  else
    log "Claude usage ($label): couldn't read it; going on without the check"
  fi
  [[ -z $over ]] && return 0
  USAGE_STOP="Claude's $over"
  return 1
}
