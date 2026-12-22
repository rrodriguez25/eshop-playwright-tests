# Loop System

How the suite's work is run unattended: bash scripts start headless Claude sessions, one per
step, each running as a dedicated agent that has one role and only the tools that role needs.
The scripts handle the control flow: the order of steps, the review rounds, the limits, git, and
pull requests. The agents do the work the skills describe.

Status: Loop A (Write, Mine, Harvest), the launcher and Loop B (failure triage) are built; see
[Build order](#build-order).

## Why scripts, not an orchestrating skill

An earlier plan had a `playwright-suite` skill that would have looped the writer and the
reviewer until a batch passed, then pushed it. That is fixed control flow. A script runs it the
same way every time; a skill would be a model following instructions it can drift from. So the
scripts orchestrate, and the agents never push or open pull requests.

## Pieces

| Piece | Where | Does |
| --- | --- | --- |
| Launcher skill | `.claude/skills/loop-launch/SKILL.md` | In an interactive session, turns what a person asks for into a launch script (see [Starting a run](#starting-a-run)) |
| Launch scripts | `.loop/launch/<date>-<loop>-<mode>-<module>.sh` and `.cmd` (gitignored) | The executable the launcher writes and the person runs in their own terminal; the `.cmd` beside it runs the same run from cmd or PowerShell |
| Windows wrapper | `loop/launch.cmd` | What every launch `.cmd` calls, and usable by hand: `loop\launch.cmd .loop\launch\<name>.sh`. It only finds Git's `bash.exe` and hands it the script; the launch script stays the one place a run's settings live (`pnpm test:loop` checks it) |
| Entry script | `loop/loop.sh`, `loop/loop-b.sh` | What a launch script calls: `loop/loop.sh <mode> <module> [options]` for Loop A, `loop/loop-b.sh --run <id> [options]` for Loop B |
| Config | `loop/config.sh` | Every setting a run can change, with its default and a comment (see [Configuration](#configuration)) |
| Library | `loop/lib/` | `common.sh` (paths, config, logging), `preflight.sh` (checks before a run, and the run lock), `run-agent.sh` (one headless call), `json.mjs` (reads results, reads a value from an answer, and fills prompt templates, since Git Bash has no `jq`), `rows.mjs` (the rows Write still owes, and its progress count, from `scenarios:report --json`), `git.sh` (worktree, branch, push, pull request), `report.mjs` (the batch and findings text in prompts, and the run's report: the pull request's description and `summary.md`). Loop B adds `failures.mjs` (the failures to triage, from a run's `run-results.json`), `score.mjs` (a seeded run's triage against the key) and `triage-report.mjs` (the writer's findings and Loop B's report). Each `.mjs` has a test `pnpm test:loop` runs |
| Prompts | `loop/prompts/<mode>-<agent>.md` | The task each call gives its agent, with placeholders the script fills (`{{module}}`, `{{findings}}`) |
| Schemas | `loop/schemas/*.json` | The JSON each agent returns (`--json-schema`), so the script branches on data, not prose |
| Agents | `.claude/agents/<name>.md` | One per role: its instructions and the tools it has. Its model and turn limit come from `loop/config.sh` |
| Permissions | `loop/permissions/<agent>.json` | Each agent's command and path rules and the push-blocking hook, passed to its calls with `--settings` |
| Hook | `loop/hooks/guard.mjs` | In loop sessions, refuses `git push`, `git remote` and `gh`, a package manager run outside the run's checkout, and file edits outside it. With `--blind` (the triager) it also refuses git, reads outside its checkout and the run's evidence, and anything naming the seeded faults (`pnpm test:loop` checks it) |
| Run record | `.loop/runs/<run id>/` (gitignored) | `run-info.tsv` (the settings the run used), `run.log`, every call's task, prompt, JSON result and answer, `steps.tsv` (status, cost, turns and time per call), the coverage report before and after each batch, `usage-<label>.json` (each reading of Claude's usage), `state.tsv` (a Write run's place, for a resume), `stop.txt` (why it ended), `stops.txt` (a resumed run's earlier stops), `summary.md` |

## Agents

| Agent | Skills | May | Model (default in `loop/config.sh`) |
| --- | --- | --- | --- |
| `scenario-miner` | `test-scenario-discovery` | Read the repo and eShop's source, drive the browser (Playwright MCP), edit `test-tooling/scenarios/` and `tests/` (probes, and `claims()` in Harvest), run `pnpm check:scenarios`, `scenarios:report`, `typecheck` and Playwright, commit | Opus |
| `test-writer` | `test-writer`, then `test-data-seeder` and `mapping-page-objects` when its procedure reaches them | Edit `tests/`, `pages/`, `fixtures/`, `helpers/`, `api/`, `test-tooling/scenarios/` (a row's behaviour text, when Loop B updates an out-of-date test); log bugs with `pnpm bugs:add`; run `pnpm` checks and Playwright; commit | Opus |
| `test-reviewer` | `test-reviewer` | Read, run `pnpm` checks and Playwright, read git history. No edits, no commits | Opus |
| `failure-triager` | `failure-triage` | Read its own checkout and the run's evidence (with eShop's source at the tested commit, no history), rerun a failing test (`pnpm exec playwright test`). No edits, no commits, no git | Opus |

How an agent is put together, checked with headless calls on Claude Code 2.1.336:

- **Its skill comes from the prompt.** Every call's prompt starts with the skill's slash command
  (`/test-reviewer …`), which loads the whole skill. The `skills:` field of an agent file doesn't
  load anything when a session runs as that agent (`--agent`); it only works for subagents. The
  writer loads the seeder and mapper skills with the Skill tool when its procedure reaches them.
- **Its tools are in the agent file, by name only** (`tools: Read, Grep, Glob, Bash, Skill,
  StructuredOutput`). `StructuredOutput` must be listed: `--json-schema` delivers the answer
  through that tool, and an agent without it silently answers in prose instead. A rule with a
  pattern doesn't belong there: in `tools` it isn't recognised, and in `disallowedTools` it takes
  the whole tool away (`Bash(git push *)` removes Bash).
- **Its command and path rules are in `loop/permissions/<agent>.json`,** a settings file each call
  passes with `--settings`: which `pnpm` and `git` commands it may run, which folders it may edit
  (`Edit(tests/**)` covers Write too), and the deny list. In `dontAsk` mode, anything not allowed
  is refused. Read-only commands (`git log`, `git diff`, `git status`) need no rule, but a
  redirect to a file (`> /tmp/run.txt`) counts as a write and is refused outside the agent's
  folders; the agent files say so. The same file sets `attribution` to empty strings, so the
  agent's commits carry no `Co-Authored-By` trailer: calls read only project settings
  (`--setting-sources project`), never the person's own, so an attribution setting there doesn't
  reach them.
- The seeder and the mapper aren't separate agents. A test's data or page-object needs show up
  while the test is being written, so the writer handles them in the same session.
- Every agent is denied `git push`, `gh` and anything that changes a remote, by its permissions
  file and by the `PreToolUse` hook it registers (see [Safety](#safety)).
- The reviewer starts fresh on every call and never sees the writer's session, so its review
  isn't anchored on how the change was written.

## Starting a run

A person doesn't type `loop.sh`'s options. They tell an interactive Claude session what they
want, and the `loop-launch` skill writes a script they then run themselves:

1. **Ask.** "Run Loop A, Write, on basket; only the checkout rows; the coupon dialog is flaky
   in Firefox, ignore that." The request names the loop, the mode and the module, and may add
   details: a subset of rows, limits, and notes for the agents.
2. **Check.** The launcher checks the request against the repo before it writes anything:
   - the module is in `test-tooling/modules.json`;
   - the rows named exist, and for Write are approved and still missing a test (`pnpm
     scenarios:report <module>`);
   - for Mine, the screens and endpoints no row names yet.

   It asks only when the request is ambiguous or the check fails: an unknown module, rows that
   are already covered, a mode the loop doesn't have.
3. **Write.** With `loop/lib/launch-files.mjs`, which checks the mode, module and options and never
   overwrites a file, it writes `.loop/launch/<date>-a-<mode>-<module>.sh` in the main checkout
   (the folder runs start from, even when the session works in a worktree), and a notes file
   beside it, `<same name>.notes.md`. The script is short and readable:

   ```bash
   #!/usr/bin/env bash
   # Loop A, Write, basket. Asked for on 2026-12-04: only the checkout rows.
   set -euo pipefail
   cd "$(git rev-parse --show-toplevel)"
   exec loop/loop.sh write basket \
     --rows 'BAS-CHECKOUT-*' \
     --max-rounds 3 --timeout 45 \
     --notes .loop/launch/2026-12-04-a-write-basket.notes.md
   ```

   The notes file holds the person's details and clarifications, in their words. `loop.sh` adds
   it to every agent's prompt as the requester's instructions for this run. They narrow or
   explain the task; they never override the skills, the conventions or the safety rules.

   Beside them it writes `<same name>.cmd`, the Windows launcher for this run. It always has
   the same three lines (with CRLF line endings) and never holds a setting: it hands the `.sh`
   beside it to `loop\launch.cmd`, so it works from any folder.

   ```bat
   @echo off
   rem Loop A, Write, basket. Runs the launch script beside this file with Git Bash.
   call "%~dp0..\..\loop\launch.cmd" "%~dpn0.sh"
   ```
4. **Run.** The launcher prints the commands and stops. It never runs the script. The person can
   read the script and edit the notes, then run it in their own terminal, whenever they choose:
   - from cmd or PowerShell: `.loop\launch\….cmd`;
   - from Git Bash: `bash .loop/launch/….sh`.

   No Claude session starts a run, even when asked to: a run lasts up to its time limit and
   spends money on agents, so only a person starts one, deliberately. `loop.sh` enforces it
   before anything else: it exits 2 when `CLAUDECODE` is set, which Claude Code sets in every
   command it runs, and there's no override. It guards against starting a run by accident; a
   session that strips the variable on purpose isn't stopped, which is why the rule is also
   written here and in the launcher.

   Why the wrapper, not `bash` from cmd or PowerShell: on Windows with WSL, the `bash` on PATH
   is WSL's, which would run the loop in Linux with another node, pnpm and claude. The wrapper
   finds Git's `bash.exe` (from `CLAUDE_CODE_GIT_BASH_PATH`, then from where `git.exe` is
   installed) and starts the script in its own folder. `.cmd` files are checked out with CRLF
   line endings (`.gitattributes`), since cmd misreads batch files that have LF only. When the
   run ends, the wrapper says how (finished, stopped for a person, or another exit code) and waits
   for a key, so a window opened by double-clicking the `.cmd` stays open to be read; errors
   before the run (Git Bash not found, a missing script) wait too. A batch file can't tell a
   double-click from a PowerShell window, so it always waits; `LOOP_NO_PAUSE=1` skips it.

The launcher uses only the options in [Configuration](#configuration). Anything they can't
express goes in the notes.

## Configuration

Every setting a run can change is in one file, `loop/config.sh`. Each setting has a default and a
comment saying what it does. The scripts read nothing from anywhere else, and the launcher reads
this file to know which options exist.

```bash
# loop/config.sh: every setting a loop run can change. A launch script overrides any of them
# with loop.sh's options (--timeout 90); the value a run used is saved in its run record.

LOOP_TIMEOUT_MIN=120         # --timeout: time limit for the whole run, in minutes
LOOP_MAX_ROUNDS=3            # --max-rounds: Write, review rounds per batch before stopping
LOOP_MAX_BATCHES=0           # --max-batches: Write, batches that pass before stopping; 0 = no limit
LOOP_REPEAT_EACH=2           # --repeat-each: how many times the reviewer runs each changed spec
LOOP_USAGE_STOP_PCT=85       # --usage-stop-pct: Write, skip a batch when Claude's 5-hour or weekly usage is at or above it; 0 = off
LOOP_BASE_BRANCH=main        # branch each run starts from and opens its pull request against

# Model and turn limit per agent (--model and --max-turns on each call).
LOOP_MODEL_MINER=opus
LOOP_MODEL_WRITER=opus
LOOP_MODEL_REVIEWER=opus
LOOP_MAX_TURNS_MINER=200
LOOP_MAX_TURNS_WRITER=300
LOOP_MAX_TURNS_REVIEWER=150

LOOP_BUDGET_USD=             # cost cap per agent call; empty = no cap
```

The turn limits above are starting guesses, tuned from the first runs' records.

- **Precedence:** the config's defaults, then the options a launch script passes. There are no
  environment variables in between, so what a run used is always either the file or the script.
- **Not configuration:** what an agent may do. Its tools stay in `.claude/agents/<name>.md`, its
  rules in `loop/permissions/<agent>.json`, and the push block in the hook, so changing a setting
  can never loosen safety. Secrets and
  local paths stay in `.env`.

`loop.sh`'s options:

| Option | Means |
| --- | --- |
| `--rows <ids or patterns>` | Write: only these rows (`ORD-READ-*`). Mine: only these inventory screens and endpoints (`webapp:/user/*, POST /Account/Login`). Harvest: only the tests in these spec files (`tests/ui/login*`). Commas separate patterns, and so do spaces, except inside an endpoint id. Default: everything |
| `--base-branch <branch>` | The branch the run starts from and opens its pull request against (`LOOP_BASE_BRANCH`). To try a loop change from a pushed branch before it's merged |
| `--notes <file>` | The requester's details, added to every agent's prompt |
| `--timeout`, `--max-rounds`, `--max-batches`, `--repeat-each`, `--budget-usd`, `--usage-stop-pct` | Override the setting of the same name in `loop/config.sh` for this run |
| `--local` | Don't push or open a pull request; the commits stay in the run's worktree. For trying the loop out |
| `--resume <run id>` | In place of the mode and module: carry a stopped Write run on from the step that stopped ([Resuming a run](#resuming-a-run)). Takes the limits above; keeps the run's own rows, notes, base branch and `--local` |

## Loop A

`loop/loop.sh mine <module>`, `loop/loop.sh harvest <module>` or `loop/loop.sh write <module>`,
usually started from a launch script.

Every run starts the same way:
1. `preflight.sh`: eShop answers on its URLs; `.env` exists; `gh` is logged in; `git fetch`
   works; no other loop run is in progress (a lock file in `.loop/`). Why one at a time: every run
   shares one eShop and its single order queue, and the specs' timeouts assume one suite run's
   load.
2. `git.sh` creates a worktree, `.loop/worktrees/<run id>`, and a branch,
   `loop/<mode>-<module>-<date>-<time>`, from `origin/$LOOP_BASE_BRANCH`. It installs dependencies
   there and copies the local `.env` into it. The `.env` stays local: it is gitignored and never
   leaves the machine.

A run's id is `<date>-<time>-<mode>-<module>` (`2026-12-10-153012-write-ordering`), to the
second, so runs started one after another never share a record or a branch.

A run that stops for any reason (a limit, `needs-human`, a failure) keeps its worktree and run
record for a person to look at, and pushes nothing it hadn't already pushed. The summary names
the worktree, and a person removes it when done, from Git Bash: `rm -rf <path>/node_modules &&
git worktree remove <path>`. Why: `node_modules` has paths longer than Windows allows by default,
and `git worktree remove` alone unregisters the worktree but leaves its folders behind, even
with `core.longpaths`; Git Bash's `rm` deletes them.

### Mine: discover scenarios

1. The script regenerates the inventory from eShop's source (`pnpm inventory:generate`) in the
   run's worktree, and commits any change on its own, before the miner starts. `inventory.mjs`
   lists what it added, removed or moved between modules; that list goes in the miner's prompt and
   in the pull request's **Inventory** section, so a person reviews the new surface with the rows
   mined for it. When it can't be regenerated (typically a new page or endpoint that belongs to no
   module in `modules.json`), mining uses the committed inventory and the run reports why under
   **Needs attention**. The generator's warnings (an eShop project `services.json` doesn't list
   yet) don't stop it, so they go in the Inventory section and under Needs attention instead, on
   every Mine run until someone deals with them. Endpoints come from the OpenAPI documents saved in `api/generated/`, so a
   changed API reaches the inventory only once those are refreshed (`pnpm generate:api-types`),
   which Mine doesn't do: it also regenerates the types the suite compiles against.
2. `scenario-miner` mines the module from eShop's source and the running app into new catalog
   rows and commits them. Its prompt lists the module's inventory screens and endpoints no row
   names yet (`rows.mjs unnamed`, narrowed by `--rows`), new ones included. An empty list doesn't
   end the run: a screen a row already names can still have behaviour no row states. The miner
   never edits the inventory; a page it finds that the inventory doesn't list goes in its gaps.
3. The script checks the miner's commits (`check_mined`), counted from after the inventory
   commit: `scope.mjs` (Mine changes only `test-tooling/scenarios/`) and `pnpm check:scenarios`
   (0 errors). If either fails, the miner's session is resumed with the problems
   (`mine-miner-fix.md`), once; if they still fail, the run stops for a person and pushes nothing.
4. The script pushes the branch and opens a pull request whose description is built from the
   miner's answer (`loop/schemas/mine.json`): rows by kind, suspected eShop defects, tests that
   already check a new row, gaps, questions, the warnings its rows cause, and the checks and cost.

A miner that commits nothing ends the run with exit 0; its answer says why. When the script
committed a regenerated inventory, that still goes to a pull request on its own.

**Merging that pull request approves the rows.** That is the human checkpoint: Write only uses
rows already on `main`.

### Mine: harvest scenarios

The same steps, but the miner starts from tests that already exist and claim no row: `pnpm
scenarios:report --unclaimed --json`, narrowed by `--rows` to spec files. Every such test is
offered, whatever its module; the miner leaves unclaimed, with the reason, the ones that belong to
another module or check the suite's own code. For each one it keeps, it finds the eShop source the
test relies on, claims the row that states it or writes one, and adds the matching `claims()`
to the test. A run with no unclaimed test ends at once, with exit 0.

Harvest is the only mode where the miner may edit a spec, and only to add `claims()`:
`scope.mjs` compares each changed spec with its `claims()` calls and their import removed and
whitespace ignored, and refuses any other difference, a new file under `tests/` (a mining probe
left behind) and any change outside `tests/` and `test-tooling/scenarios/`. Because specs
change, the script also runs `pnpm typecheck` with `check:scenarios` before it pushes.

The miner follows `test-scenario-discovery`'s "Harvest" section, written from the first real
harvest run (on identity): it claims an existing row from any catalog, writes new rows only in the
run's module, and leaves tests of the suite's own code unclaimed. The prompt asks it to note in
`notes` what the procedure didn't anticipate, so the skill keeps improving from real runs.

### Write: tests for approved rows

```
scenarios:report ─► writer: next batch ─► reviewer ─┬─ pass ─────────► push batch, open/update PR ─► next batch
                                       ▲            ├─ changes-needed ─► writer (same session) + findings ─┘ (max 3 rounds)
                                       │            └─ needs-human ────► stop, summary
                                       └───────────────────────────────── until no row is missing, or no progress
```

1. The script reads `pnpm scenarios:report <module> --json` and lists the rows that still owe a
   test (`rows.mjs`), narrowed by `--rows` and without the rows set aside earlier in the run. If
   none is left, the run is done.
2. `test-writer` gets that list, takes one batch from it, following its skill (batches by the
   data they need, about ten tests or fewer), commits and stops. It answers with every row it
   took and its result: `covered`, `blocked` (wrapped in `knownBug`) or `set-aside` (left
   unclaimed, with the reason: a layer the suite can't reach, or no requirement eShop enforces).
   Rows set aside are never offered again in the run and are listed under **Needs attention**. A
   batch that only set rows aside, with no commit, goes straight back to step 1.
3. `test-reviewer` reviews the batch's commits and runs them. It returns a verdict:
   - `pass`: when the review left nits, the nit round runs first (below). Then the script pushes
     the branch and opens the module's pull request, or updates it, and goes back to step 1.
   - `changes-needed`: the script resumes the writer's session (`--resume`) with the findings.
     Then the reviewer runs again, fresh. After 3 rounds without a pass, the run stops for a
     person.
   - `needs-human`: the run stops. Examples are a row that seems wrong, or a requirement eShop
     doesn't enforce.
   **The nit round** (`nit_round` in `loop.sh`), at most one per batch. A passing review's nits
   are small, but most are worth fixing, and leaving them all to the person merging cost more
   than fixing them here (PR #45 left six; five were fixed by hand afterwards):
   - The script resumes the writer's session with the nits (`write-writer-nits.md`). It fixes
     each, or disputes it with a reason, changes nothing else, and commits.
   - The script runs `pnpm typecheck` and `pnpm check:scenarios`, then a review scoped to the nit
     commits only (`write-reviewer-nits.md`): is each nit fixed or soundly disputed, is each fix
     correct, and does nothing go beyond the nits. It runs the specs those commits changed.
   - The commits stay when that review passes. Anything it notices goes to the person merging as
     a nit, never back to the writer. A dispute it disagrees with is listed the same way.
   - Otherwise (a check fails, the review asks for changes, or a call ends early, such as at the
     time limit) the script drops the nit commits (`git reset --hard`) and pushes the batch as it
     passed, with the original nits listed. Nothing in the round stops the run.
   - It records `batch-<n>-nits.outcome`: `fixed`, `all disputed` (no commit, no second review),
     or `dropped: <why>`. The report shows it on the batch's heading in **Added**.
4. The run stops for a person, and pushes nothing more, when a batch commits nothing and sets no
   row aside, or passes review without raising the module's covered and blocked count: it isn't
   making progress, so it can't loop forever.

After every agent call the script checks the worktree is still on the run's branch
(`check_worktree` in `loop/lib/git.sh`). Files the agent left untracked, such as a throwaway probe
spec it couldn't delete (`rm` is refused in a loop run), are moved into the run's folder,
`.loop/runs/<run id>/leftovers/`, so the next step starts clean and nothing is lost; uncommitted
changes to tracked files are left in place. Neither is reviewed or pushed: the moved files are
noted under **Needs attention**, Good to know, and the uncommitted changes under To do by hand.

Exit codes: 0 the run finished (no row left, or `--max-batches` reached), 1 it stopped for a
person, 2 the command was wrong. `--local` runs everything but the push and the pull request, for
trying the loop out: the commits stay in the run's worktree.

All the batches of a run go to the same pull request. After each batch that passes, the script
rewrites the pull request's description as a report of the whole run so far, built from the
writer's and the reviewer's JSON results:
- **Tests written,** one line above Added: how many tests the batches that passed review add,
  each test counted once, with a count per batch and the rows they claim. The description is
  rewritten after each batch, so the total grows as batches land.
- **Added:** each batch, with the rows its tests claim and the tests, page objects, fixtures and
  helpers it added.
- **Issues found:** bugs logged in `data/bugs.json`, each with its Expected, Actual and Source on
  a line of their own, and rows left blocked by a known bug. Why separate lines: a reviewer
  compares expected with actual, and one run-on sentence hides where one ends.
- **Needs attention,** in three groups by what the person merging does with each item (an
  empty group is left out):
  - **Fix or decide before merging:** rows set aside and why, findings the writer disputed, the
    nits the writer disputed in the nit round and the nit review's own nits, and a passing
    review's nits when the nit round dropped its fixes. A review finding's suggested fix goes
    on a line of its own under its box. In Mine and Harvest: questions and warnings.
  - **To do by hand:** why the run stopped, if it stopped early; what the agents couldn't do
    (`todo` in their answer, such as an edit outside the folders they may write); and what the
    script found that needs a person (`attention.txt`: uncommitted changes, an inventory that
    couldn't be regenerated).
  - **Good to know:** information with nothing to do (`notes`), what the tests or probes leave in
    eShop (`data`, one line per batch), files the run moved to `leftovers/` (`notes.txt`), and in
    Mine and Harvest the gaps and tests that already check a new row.
  Agents don't report rows left for a later batch: the run tracks them, and a later batch would
  make the note out of date.
  The first two groups are GitHub task lists (`- [ ]`): tick an item in the pull request once
  it's handled, fixed or left as it is, and the pull request list shows the progress ("2 of 5
  tasks"). When an item is left as it is, a one-line comment says why. The loop doesn't tick
  boxes: it writes the description once, when it pushes.
- **Checks and cost:** the checks run with their counts, the review rounds per batch, and the
  cost per step.

The pull request still needs a person's review and merge. The loop never merges.

### Claude's usage limit

Loop runs use the same Claude subscription as everything else on the machine, so a long run can
use up the 5-hour or the weekly window.

- **A call the limit refuses** comes back with `api_error: "usage_limit_reached"`. The run stops
  with `Stopped at <step>: Claude's usage limit was reached (You've hit your 5-hour limit · resets
  4am (America/Toronto))`, followed by the resume command for Write (`Start the run again after
  the reset` for Mine and Harvest). That line is in `stop.txt`, `summary.md` and the pull
  request's description. In a nit round, the limit stops the run too, instead of dropping the
  fixes as other failures there do: running out of quota says nothing about the nits.
- **Before each Write batch** the script reads the quota with a headless `claude -p "/usage"`
  (free: it runs no model; `usage.mjs` reads it) and logs both windows to `run.log`. At or above
  `LOOP_USAGE_STOP_PCT` (85) on either window it stops before the batch, between two pushed
  batches: `Stopped before batch 6: Claude's 5-hour usage is at 88% (limit 85%), resets 4am
  (America/Toronto)`. One batch can use a good part of a 5-hour window, so a batch started below
  the limit can still hit it; the resume covers that. The `/usage` text isn't a documented format,
  so the script stops only on a clear reading (a percentage of 0 to 100 on a "Current session" or
  "Current week" line); anything else is logged and the run goes on. `0` turns the check off. Mine
  and Harvest only log the reading at the start: they are one miner call, with no batch to skip.

### Resuming a run

`loop/loop.sh --resume <run id>` carries a stopped Write run on: same record, worktree, branch and
pull request, the run's own rows, notes, base branch and `--local`, and its limits unless the
command gives new ones. The time limit starts again, and batch counts carry on, so
`--max-batches` covers the whole run. The `loop-launch` skill writes the launch files
(`launch-files.mjs resume <run id>`).

- **The run's place:** Write keeps `state.tsv` in the run record (`state.mjs`), updated after
  every step: the batch, its base commit, the writer's session and last answer, the last review's
  answer and the commit it saw, the commit before the nit round, the batches passed, and the last
  step that finished (`write-started`, `write`, `review-<r>:<verdict>`, `fix-<r>`, `nits`,
  `nits-review`, `pushed`).
- **Where it picks up** (`state.mjs next`):

  | Last step | The resume |
  | --- | --- |
  | `pushed`, or none | Starts the next batch, as usual |
  | `write-started` (the writer's first pass was cut off) | Resets to the batch's base and writes the batch again, in a new session |
  | `write` | Review round 1 |
  | `review-<r>:changes-needed` | Fix round r, in the writer's session, from the commit that review saw |
  | `fix-<r>` | Review round r+1 |
  | `review-<r>:pass` | The nit round, from the commit the review saw |
  | `nits` | The nits' review |
  | `nits-review` | Coverage, push and pull request |

  A step a stop cut off starts again from the commit it started from, so a half-finished call's
  commits are never reviewed or pushed. A rerun fix or nit round resumes the writer's session,
  which remembers the undone attempt, so its prompt starts by saying the attempt was cut off and
  reset (`{{rerun}}` in `write-writer-fix.md` and `write-writer-nits.md`, empty otherwise).
  `state.tsv` is written as soon as the run's worktree exists, so even a stop before batch 1 can
  be resumed. A resume into the middle of a batch reads Claude's usage first and stops again if
  it's still over the limit. A step run again keeps its name (`batch-5-review-1`); its
  earlier record files are replaced, and `steps.tsv` keeps a line for each call.
- **What it refuses** (exit 2, nothing changed): a run that isn't Write, a run that finished
  (`stop.txt` starts with `Done`), a record without `state.tsv` (runs started before resume
  existed), and a run whose worktree is gone. A run still going holds the run lock, so its resume
  exits 1.
- **The record:** the stop being resumed moves from `stop.txt` to `stops.txt`, with its time, and
  `run-info.tsv` gets a `resumed` line with the settings in force (the last value of a key wins).
  The report lists earlier stops under the last one.
- A stop for a person can be resumed once the cause is dealt with. After a stop for the review
  round limit, the resume stops again unless it's given a higher `--max-rounds`.

## The agent call

`run-agent.sh` makes every call the same way:

```bash
timeout "${seconds_left}s" claude -p \
  --agent "$agent" --settings "loop/permissions/$agent.json" \
  "${session_flags[@]}" \
  --output-format json --json-schema "$(cat "loop/schemas/$schema.json")" \
  --permission-mode dontAsk --permission-prompts none \
  --model "$model" --max-turns "$max_turns" \
  "${budget_flags[@]}" \
  -- "$prompt" \
  > "$run_dir/$step.json"
```

- `session_flags` is `--session-id <new uuid>` on an agent's first call, and `--resume <that
  uuid>` when the writer's session continues with the reviewer's findings.
- `--json-schema` takes the schema itself as JSON, not a file path, so the script reads the file.
- The prompt goes last, after `--`. Before it, the CLI would read the prompt as one more value of
  a list option such as `--allowedTools`, and stop.
- `model` and `max_turns` come from the agent's settings in `loop/config.sh`. `budget_flags` is
  `--max-budget-usd <n>` only when `LOOP_BUDGET_USD` is set.
- `seconds_left` is what remains of the run's time limit (`--timeout`, 120 minutes by default),
  measured from when `loop.sh` started. A call can't start once no time is left.

It stores the result, then classifies it, in this order:

| Result | Means |
| --- | --- |
| `api_error` is `usage_limit_reached` (HTTP 429; `result` holds Claude's message with the reset time) | Claude's usage limit refused the call: stop, saying so with the reset time and, for Write, the resume command ([Claude's usage limit](#claudes-usage-limit)) |
| Exit code 124 | The run's time ran out: stop for a person |
| `subtype` is `error_max_turns` (the CLI exits 1 and still writes the JSON) | The call's turn limit was hit: stop for a person |
| `subtype` is `success`, `is_error` is false, and `structured_output` is present | ok: the script reads the agent's answer from `structured_output`, including a `needs-human` status the agent sets itself |
| Anything else: another non-zero exit, no JSON, an error `subtype` | Failed: stop, keep the record |

`permission_denials` lists the calls a rule or the hook refused, and the run record keeps it,
but the script doesn't stop on it: an agent may try something, be refused, and finish another
way. A tool the agent doesn't have at all is never offered, so it never shows up there. An agent
that can't do something it needs says so in its answer (status `needs-human`, with the reason),
and every schema has that status.

Checked on Claude Code 2.1.336: the JSON has `type`, `subtype`, `is_error`, `result`,
`structured_output`, `session_id`, `num_turns`, `total_cost_usd`, `usage` and
`permission_denials`. A call with `--json-schema` takes a turn more than the same call without
it, which the turn limits allow for.

## Safety

The scripts run on native Windows (Git Bash). Claude Code has no command sandbox there, so
these are the controls:

- **Explicit permissions.** `dontAsk` mode: an agent can use only the tools its agent file lists,
  and only the commands and folders its permissions file allows; anything else is refused, not
  prompted. `bypassPermissions` is never used.
- **No pushes from agents.** Each permissions file denies `git push`, `git remote` and `gh`, and
  registers `loop/hooks/guard.mjs`, which refuses them in any form (`git -C dir push`,
  `… && gh pr create`). Both apply only to the sessions the loop starts, so interactive sessions
  are unaffected. Only `git.sh` pushes.
- **eShop's clone stays read-only.** Agents read it (it's added with `--add-dir`) but the guard
  refuses any file edit outside the run's checkout, and any package manager run outside it or
  with `cd`, `--dir` or `-C`. `run-agent.sh` also sets `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1`,
  so the shell goes back to the checkout after every command. Why: without it, an agent that ran
  `cd` into eShop to read code stayed there, and its next `pnpm typecheck` installed packages in
  eShop's clone (found in the step 2 trial; the clone was restored).
- **Limits.** The whole run has a 2-hour time limit, each call has a turn limit, and a Write
  batch gets at most 3 review rounds. There is no cost cap for now. The run record lists the cost
  of each step, so a cap can be added later from real numbers (`--max-budget-usd`).
- **Tests run.** The writer and the reviewer follow the conventions' rule (section
  12): only the specs a batch added or changed (`--repeat-each=2`), never the whole suite or a
  whole project, even when a shared page object or fixture changed. Their permissions don't allow
  `pnpm test` either. The pull request lists what ran, and CI's Scoped tests workflow runs on
  the pull request with every spec the batch affects (the whole suite when it changed shared
  code). Why: the first real Write run's reviewer ran
  the whole suite in each round, which took most of its 18-minute second round, and tests in
  other modules failed under that load and passed on a rerun.
- **Isolation.** Each run works in its own worktree and branch from the base branch, and only one
  run is in progress at a time. Nothing it does touches the main checkout.
- **No `--bare`.** It would skip the hooks, the skills and `CLAUDE.md`.

## Loop B: failure triage

Loop B turns a failed Regression run into decisions and the changes each calls for:
`loop/loop-b.sh --run <run id> [options]`, launched like Loop A (`loop-launch` writes
`<date>-b-triage-<run id>.sh`, `.notes.md` and `.cmd`). For each failure the `failure-triager`
decides one kind; failures that share a cause are one finding:

| Kind | Loop B does |
| --- | --- |
| **Test issue:** the test is wrong and eShop is right, in one of two ways: **out of date** (eShop changed on purpose) or **unreliable** (it passes or fails against the same eShop, through its own timing, waiting or shared data) | `test-writer` updates an out-of-date test (and its page object, and the claimed row's behaviour text when its title changes), or fixes an unreliable test's waiting or data and runs it with `--repeat-each=3` (conventions §12); `test-reviewer` reviews it |
| **eShop bug:** eShop does the wrong thing | `test-writer` logs it (`pnpm bugs:add`) and wraps the failing step in `knownBug`; `test-reviewer` reviews it. Loop B never changes eShop: fixes go through the fork's pull requests |
| **Environment:** the run's setup, not eShop's code or the test | Report only, under Needs attention: what to check and where it shows |

Only failures with outcome `unexpected` are triaged: a known bug that showed is already logged,
and a test that passed on a retry isn't audited.

### A run, step by step

1. **Fetch**, by the script (agents can't use `gh`), before any record or lock: the run must be a
   finished Regression run. Its `playwright-report` artifact (the HTML report, `run-results.json`,
   `known-bugs.json`, and `run.json`, what the run tested: eShop's repository and commit, whether
   it was seeded, the suite's commit and branch), each shard's `eshop-log-<n>`, and main's
   `history/` files from `gh-pages`. A run from before `run.json`, or with nothing to triage,
   stops here.
2. **Preflight**: Loop A's checks, then two more. eShop's clone (`ESHOP_SOURCE_DIR`) must be on the
   commit the run tested, with no changes: the triager reruns failing tests and the writer and
   reviewer run their specs against the local eShop, so it must be the eShop the run tested. The
   script never moves the clone or restarts eShop; it stops and says what to do. And the failing
   specs must not have changed on the base branch since the run's suite commit: the fixes start
   from the base branch, so a spec changed since would be fixed blind. Run a fresh Regression
   instead.
3. **Triage**, one `failure-triager` call. It works **blind** in a worktree of its own (below),
   with the run's evidence in `.loop/runs/<run id>/evidence/`: the failures, the reports, the
   logs, the history, and eShop's source exported at the tested commit without its git history.
   It may rerun a failing test against the local eShop. The requester's notes don't reach it.
4. **Score**, a seeded run only, by the script: `score.mjs` compares the findings with the key,
   read only now. A fault counts only if its tests failed; its kind is right when all of them sit
   in findings of its kind, and its grouping exact when one finding holds exactly them. Failures
   outside the key are listed as extra.
5. **Act**: when a finding is a test issue or an eShop bug, one `test-writer` call with those
   findings, then `test-reviewer`, with fix rounds that resume the writer's session, up to
   `--max-rounds`. A passing review's nits go to the report. Environment findings go straight to
   the report. On a seeded run the writer and reviewer (never the triager) are told it's seeded:
   its pull request never merges, so they don't edit the key or the seeded docs, and don't ask
   for changes that would matter only if it merged. The first run stopped for a person on exactly
   that, when a retitled test left the key naming its old title.
6. **Publish**, unless `--local`: push the branch and open a **draft** pull request whose
   description is the report. A seeded run's is titled `Loop B on seeded run <id> (never merge)`
   and closed as soon as it opens: its fixes are right only for the seeded eShop, but the closed
   pull request keeps its diff and report readable. A run that committed nothing opens no pull
   request; its report is in `summary.md`. A seeded run's score is recorded on the report site's
   Loop B triage page by the Record triage score workflow, which the script starts.

The report (`triage-report.mjs`) has the run triaged, the score on a seeded run, the findings with
their evidence and what was done, the bugs logged (Expected, Actual and Source on lines of their
own), Needs attention (environment findings, low-confidence findings, failures no finding holds,
the writer's to-dos, the reviewer's nits), and checks and cost.

### Working blind

A seeded run's score means something only if nothing tells the triager what was planted, and a
real triager wouldn't know either. So the triager:

- runs in a worktree of its own from the base branch, with `data/seeded-faults.json`,
  `docs/seeded-faults.md`, `.github/`, `test-tooling/seeded/` and `scripts/check-seeded.ts`
  deleted, removed again after its call;
- reads eShop's source from the evidence folder, exported at the tested commit without history,
  never from the clone, since the planting commits' messages name what they plant;
- runs with `guard.mjs --blind`: no git, no reads outside its checkout and the evidence folder,
  and nothing naming the faults' files;
- never gets `run.json` (whether the run was seeded) or the requester's notes. Its prompt, agent
  file and skill never mention seeding (`pnpm test:loop` checks the three).

It can still read, in its checkout, that seeded runs exist (`CLAUDE.md`, this file). It can't read
what any of them plant.

A triager could also guess it is on a seeded run: such a run doesn't retry and keeps a trace of
every failure (`playwright.config.ts`). Nothing tells it which failures were planted, so the score
still holds. That is accepted.

## Build order

1. Done: `loop/config.sh`, `.loop/` in `.gitignore`, the three agent files, their permissions
   files, the push-blocking hook and its test, and the skills' "`playwright-suite` pushes" lines
   rewritten as "the loop script pushes". Each agent was checked with a headless call: its skill
   loads, its browser tools are there or not as intended, writes inside its folders work and
   outside them are refused, and `git push` is refused.
2. Done: `common.sh`, `run-agent.sh`, `preflight.sh`, `json.mjs` (with its test), the review
   schema and the reviewer's prompt template, tried on a real reviewer call against an existing
   commit. A run's worktree has no `.claude/settings.local.json` (it's gitignored), which is where
   this machine enables the Playwright MCP server and adds eShop's source folder, so
   `run-agent.sh` passes both itself (`--mcp-config .mcp.json`, `--add-dir` from
   `ESHOP_SOURCE_DIR` in `.env`). Loop sessions load the project's settings only
   (`--setting-sources project`): a person's own settings and plugins are for their interactive
   sessions, and a plugin's instructions could pull an agent off its skill. With it, no user
   plugin's skills load and the project's skills still do.
3. Done: `loop.sh` with Write mode, `git.sh`, `rows.mjs`, `report.mjs`, the writer's prompts and
   schema. Checked two ways:
   - Every path through the loop, with a stand-in `claude` on PATH and everything else real
     (preflight against eShop, the worktree, the coverage reports): a pass after a fix round
     that resumes the writer's session, the round limit, `needs-human`, a batch with no commit,
     and a batch that only sets a row aside.
   - One real run, `--local`, on ordering's one missing row, `ORD-FX-PAYMENT-FAILED`: the writer
     set it aside in 8 turns for $0.41, because one order's payment can't fail alone (it's one
     system-wide setting of eShop's PaymentProcessor), and the run finished. No real batch has
     gone through the reviewer in a loop run yet; the first module with missing rows will do
     that.
4. Done: the `loop-launch` skill and `loop/lib/launch-files.mjs`, written from launching
   identity's Harvest and Mine runs by hand. Those launches showed what the skill needs: the
   person wants the `.cmd` to run, not a command to type; the files go in the main checkout, which
   a session isolated in a worktree can't write with its file tools; the main checkout must be
   up to date, since its `loop/` is the code that runs; and the notes carry risks the skills
   don't spell out (identity's lockout after 5 failed logins).
5. Done: Mine and Harvest modes, `scope.mjs`, `pnpm scenarios:report --unclaimed`, the miner's
   prompts and schema, and `--base-branch`. Checked two ways:
   - With a stand-in `claude`: a clean Mine; a Mine with a stray file outside the catalog,
     caught by `scope.mjs` and fixed when the miner was resumed; a Harvest that changed an
     assertion and didn't fix it, stopped for a person with nothing pushed; and a Harvest with
     no unclaimed test.
   - One real Harvest run on identity, `--local`, from this branch: in 30 turns for $1.04 the
     miner started identity's catalog with 3 rows, claimed them from 5 tests, and gave a reason
     for each of the other 26. Its notes became the skill's Harvest section. No real Mine run
     yet: the first will be on identity's unnamed screens and endpoints.
6. Update [`ai-workflow.md`](ai-workflow.md)'s "Where things stand".
7. Done: Loop B. `loop-b.sh`, `failures.mjs`, `score.mjs`, `triage-report.mjs`, the
   `failure-triager` agent, its permissions and the guard's `--blind` mode, the triage prompts and
   schema, `run.json` from CI, the Record triage score workflow and the Loop B triage page, and
   `loop-launch`'s `triage`. The `failure-triage` skill was written from a blind triage of seeded
   run 50908395776 by a fresh agent, from its artifacts and a history-free copy of eShop's source:
   it grouped the 13 failures into the key's three causes, each with the right kind (kinds 3/3,
   grouping 3/3), and its process log showed where it lost time. The first loop runs on a new
   seeded run are next.
