# loop/lib/common.sh: paths, settings and small helpers every loop script sources.
# docs/loop-system.md describes the system.

# The checkout the loop scripts run from: the folder that holds loop/.
LOOP_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOOP_LIB="$LOOP_HOME/loop/lib"

# Loads loop/config.sh: every setting a run can change.
load_config() {
  # shellcheck source=../config.sh
  source "$LOOP_HOME/loop/config.sh"
}

# Prints a timestamped line to the terminal and, once a run has a record, to its log.
log() {
  local line
  line="$(date '+%H:%M:%S') $*"
  echo "$line"
  if [[ -n "${RUN_DIR:-}" && -d "$RUN_DIR" ]]; then echo "$line" >> "$RUN_DIR/run.log"; fi
}

# The value of KEY in the .env file of the current folder, or nothing.
env_value() {
  local key=$1
  [[ -f .env ]] || return 0
  sed -n "s/^${key}=//p" .env | tail -n 1 | tr -d '\r'
}

new_uuid() {
  node -e "console.log(crypto.randomUUID())"
}

# Seconds left before the run's deadline (LOOP_DEADLINE, epoch seconds), never below 0.
seconds_left() {
  local left=$(( LOOP_DEADLINE - $(date +%s) ))
  (( left > 0 )) && echo "$left" || echo 0
}
