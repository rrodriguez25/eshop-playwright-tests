# loop/lib/preflight.sh: checks before a run, and the lock that keeps runs one at a time
# (docs/loop-system.md, "Loop A"). Source common.sh first.

# Checks everything a run needs, from LOOP_HOME. Prints each problem; returns 1 if there is one.
preflight() {
  local problems=0 tool
  for tool in claude git gh node pnpm timeout; do
    if ! command -v "$tool" > /dev/null; then
      log "preflight: $tool isn't installed or isn't on PATH"
      problems=1
    fi
  done
  if [[ ! -f "$LOOP_HOME/.env" ]]; then
    log "preflight: no .env in $LOOP_HOME (copy .env.example and fill it in)"
    problems=1
  fi
  if ! gh auth status > /dev/null 2>&1; then
    log "preflight: gh isn't logged in (gh auth login)"
    problems=1
  fi
  if ! git -C "$LOOP_HOME" fetch -q origin; then
    log "preflight: git fetch origin failed"
    problems=1
  fi
  # The suite's own preflight logs every static user in: eShop's web app and Identity are up,
  # and .env's USER_PASSWORD is right.
  local out="${RUN_DIR:-/tmp}/preflight.log"
  if ! (cd "$LOOP_HOME" && pnpm -s test:preflight) > "$out" 2>&1; then
    log "preflight: pnpm test:preflight failed (is eShop running?); see $out"
    problems=1
  fi
  return $problems
}

LOOP_LOCK="$LOOP_HOME/.loop/run.lock"

# Takes the lock, or explains who holds it and returns 1. A lock whose process is gone is stale
# and is taken over.
acquire_lock() {
  mkdir -p "$LOOP_HOME/.loop"
  if mkdir "$LOOP_LOCK" 2> /dev/null; then
    echo "$$ ${RUN_ID:-unknown}" > "$LOOP_LOCK/owner"
    return 0
  fi
  local pid run
  read -r pid run < "$LOOP_LOCK/owner" 2> /dev/null || true
  if [[ -n ${pid:-} ]] && kill -0 "$pid" 2> /dev/null; then
    log "Another loop run is in progress: ${run:-unknown} (process $pid). Runs share one eShop, so they go one at a time."
    return 1
  fi
  log "Taking over a stale lock from ${run:-an unknown run}."
  echo "$$ ${RUN_ID:-unknown}" > "$LOOP_LOCK/owner"
}

release_lock() {
  local pid
  read -r pid _ < "$LOOP_LOCK/owner" 2> /dev/null || return 0
  if [[ $pid == "$$" ]]; then rm -rf "$LOOP_LOCK"; fi
}
