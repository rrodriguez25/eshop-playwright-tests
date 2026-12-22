# loop/config.sh: every setting a loop run can change (docs/loop-system.md, "Configuration").
# A launch script overrides any of them with loop.sh's options (--timeout 90); the value a run
# used is saved in its run record. What an agent may do is not here: its tools are in
# .claude/agents/<agent>.md and its command and path rules in loop/permissions/<agent>.json.

LOOP_TIMEOUT_MIN=120         # --timeout: time limit for the whole run, in minutes
LOOP_MAX_ROUNDS=3            # --max-rounds: Write, review rounds per batch before stopping
LOOP_MAX_BATCHES=0           # --max-batches: Write, batches that pass before stopping; 0 = no limit
LOOP_REPEAT_EACH=2           # --repeat-each: how many times the reviewer runs each changed spec
LOOP_USAGE_STOP_PCT=85       # --usage-stop-pct: Write, skip a batch when Claude's 5-hour or weekly usage is at or above it; 0 = off
LOOP_BASE_BRANCH=main       # --base-branch: branch each run starts from and opens its pull request against

# Model and turn limit per agent (--model and --max-turns on each call). The turn limits are
# starting guesses, to be tuned from the first runs' records.
LOOP_MODEL_MINER=opus
LOOP_MODEL_WRITER=opus
LOOP_MODEL_REVIEWER=opus
LOOP_MODEL_TRIAGER=opus
LOOP_MAX_TURNS_MINER=200
LOOP_MAX_TURNS_WRITER=300
LOOP_MAX_TURNS_REVIEWER=150
LOOP_MAX_TURNS_TRIAGER=150

LOOP_BUDGET_USD=             # --budget-usd: cost cap per agent call; empty = no cap
