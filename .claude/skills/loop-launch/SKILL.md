---
name: loop-launch
description: Use when someone asks to start, launch or run a loop (Loop A Write, Mine or Harvest) on a module of the eShop suite, to triage a failed Regression run (Loop B), or wants the launch script for a run. Checks the request, writes the run's .sh, .notes.md and .cmd in .loop/launch, and hands back the .cmd to run. Never starts the run.
---

# Loop launch

## Overview

A person asks a session for a loop run in their own words; this skill turns the request into a
launch script they run from their own terminal. The design, every option and what each mode does
are in `docs/loop-system.md` ("Starting a run", "Configuration", and each mode's section); this
skill is the procedure and doesn't repeat them.

**The skill never starts the run,** even when asked to "go ahead and run it". A run lasts up to its
time limit and spends money on agents, so only a person starts one. `loop.sh` refuses to start
from a Claude session (`CLAUDECODE` is set); never work around that. Writing the files is the
whole job: hand back the `.cmd` path and stop.

## Procedure

1. **Read the request.** It names, or implies:
   - **the mode:** `write` (tests for approved rows), `mine` (new rows from eShop's source and the
     running app) or `harvest` (rows and `claims()` for tests that claim none). "Mine" alone
     means `mine`; "scenarios from existing tests" means `harvest`;
   - **the module,** an id from `test-tooling/modules.json`;
   - **details:** a subset (`--rows`), limits (`--timeout`, `--max-rounds`, `--max-batches`,
     `--repeat-each`, `--budget-usd`, `--usage-stop-pct`), `--base-branch` to try an unmerged loop
     change, `--local` for a trial that pushes nothing, and anything else as notes.

   A loop or mode that doesn't exist (`refresh`, Loop B) isn't launched: say so. A request to
   carry on, continue or resume a run that stopped is a resume: see [Resuming a run](#resuming-a-run).
2. **Check the request against the repo** before writing anything:
   - **The main checkout** (the first entry in `git worktree list`) is the folder runs start from,
     and its `loop/` is the code that runs. Run `git -C <main checkout> fetch` and
     `git -C <main checkout> status -sb`: it should be on `LOOP_BASE_BRANCH` (`loop/config.sh`)
     and not behind. If it's behind, say so and give the `git pull` to run first.
   - **eShop is up:** the web app and the Catalog API answer (URLs in `.env.example`). The run's
     preflight checks this too; finding it now saves a wasted launch.
   - **The work exists:** for Write, `pnpm scenarios:report <module>` shows approved rows missing a
     test, and every row or pattern named matches one of them. For Mine, the same report's "Not
     named by any active row yet" list (an empty list is still a valid Mine: a named screen can
     hold behaviour no row states). For Harvest, `pnpm scenarios:report --unclaimed` lists tests
     in the spec files named.

   Ask only when the request is ambiguous or a check fails: an unknown module, rows already
   covered, nothing to harvest. Otherwise make the sensible choice and say what you chose.
3. **Write the notes.** The notes file is the requester's instructions for this run, added to every
   agent's prompt. Put in it, in plain sentences:
   - what the person said that the options can't express, in their words;
   - the focus, when the check in step 2 or a previous run's pull request named one (the items a
     harvest left for a Mine, a reviewer's leftovers);
   - any risk specific to this run the agents' skills don't spell out. Mining or testing login on
     identity: never fail a login with a static user (`data/users.json`), because Identity locks
     an account after 5 failures; failed logins and lockout only with a throwaway user.

   Notes narrow or explain the task; they never override the skills, the conventions or the
   safety rules. Leave out what the skills already say.
4. **Write the files** with `loop/lib/launch-files.mjs`, the notes on stdin:

   ```bash
   node loop/lib/launch-files.mjs mine identity --why "logout, access denied, wrong password and lockout" <<'NOTES'
   - Never fail a login with alice or bob: ...
   NOTES
   ```

   `--why` is one line saying what was asked for; it heads the `.sh`. Pass loop.sh's options as
   they are. The script checks the mode, the module and the options, writes
   `<date>-a-<mode>-<module>.sh`, `.notes.md` and `.cmd` (CRLF) into the main checkout's
   `.loop/launch/`, which is gitignored, never overwrites (a second launch of the same run gets
   `-2`), and prints the paths. Exit 2 means a wrong request and nothing written.
5. **Hand back,** briefly:
   - the `.cmd` path to run from cmd or PowerShell (or the `.sh` for Git Bash), and that the person
     starts it from their own terminal;
   - what the run will do, from step 2 (which rows or items, how many);
   - what to expect: past runs' cost and time are in `.loop/runs/*/steps.tsv`; the time limit is
     the run's `--timeout`; exit 0 means it finished (a pull request, or nothing to do), exit 1
     that it stopped for a person (`.loop/runs/<run id>/summary.md` says why);
   - that the notes file can be edited before running.

   Then stop. Once the person says they started it, a session may watch it read-only: the run's
   folder is the newest `.loop/runs/<date>-<time>-<mode>-<module>/`, and `run.log` has a line per
   step, the push and the pull request.

## Resuming a run

A Write run that stopped (Claude's usage limit, the time limit, a failed call, a stop for a person
once the cause is fixed) carries on with `loop.sh --resume <run id>`, from the step that stopped
(`docs/loop-system.md`, "Resuming a run").

1. **Find the run:** the id is the folder name in `.loop/runs/`; its `stop.txt` says why it stopped.
   It must be a Write run, `stop.txt` must not start with `Done`, the record must have a
   `state.tsv` (runs started before resume existed don't) and `.loop/worktrees/<run id>` must
   still exist. If not, say why and offer a new run instead. After a usage-limit stop, check the
   reset time in `stop.txt` has passed.
2. **Check the main checkout** as in step 2 above: the resume runs its `loop/` code.
3. **Write the files:** `node loop/lib/launch-files.mjs resume <run id> --why "<one line>"`, with
   any limits to change (`--timeout`, `--max-rounds`, …). A resume keeps the run's rows, notes,
   base branch and `--local`, so there's no notes file to write.
4. **Hand back** the `.cmd` as in step 5, saying which step the run picks up at (`state.tsv`'s
   `step`) and that the pull request and its description carry on.

## Triaging a run (Loop B)

Loop B triages a failed Regression run (`docs/loop-system.md`, "Loop B"): `loop-b.sh --run <id>`.

1. **Check the run:** `gh run view <id> --json status,conclusion,workflowName,createdAt`. It must
   be a `completed` Regression run that failed, less than 14 days old (its `playwright-report`
   artifact is kept 14 days), started since Loop B was added (it uploads `run.json`). If not, say
   why.
2. **Find the eShop commit it tested:** download its `run.json`
   (`gh run download <id> -n playwright-report -D <temp folder>`, `test-results/run.json`,
   `eshopCommit`). Compare it with the clone's (`git -C <ESHOP_SOURCE_DIR> rev-parse HEAD`). When
   they differ, the person must check the clone out on that commit and restart eShop before
   starting the run: `loop-b.sh` checks it and stops otherwise.
3. **Check the main checkout** as in step 2 above.
4. **Write the files:** `node loop/lib/launch-files.mjs triage <id> --why "<one line>" [--local]`,
   with any limits to change. The notes are for the writer and reviewer: write in them the commit
   to check the clone out on and the restart, as a reminder for the person; the triager never
   reads them.
5. **Hand back** the `.cmd` as in step 5, with the clone step first when it's needed.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Running the `.cmd`, the `.sh` or `loop.sh` after writing them | Hand back the path; the person runs it |
| Giving a loose `bash loop/loop.sh ...` command | Write the launch files; the `.cmd` finds Git Bash and keeps the settings in one place |
| Writing the files by hand, or into a worktree | `launch-files.mjs`: CRLF for the `.cmd`, no overwrites, the main checkout's `.loop/launch/` |
| Launching from a main checkout that's behind `origin` | It runs that checkout's `loop/` code: say so and give the `git pull` first |
| Putting an option's value in the notes (`only rows ORD-*`) | The option: `--rows 'ORD-*'`. Notes are for what options can't say |
| Notes that restate the skills, or override a rule ("skip the review") | Only what's specific to this run; rules aren't the requester's to change |
| Launching Write for rows no PR has merged yet | Write uses rows on the base branch only; merge the Mine or Harvest pull request first |
| Launching Loop B with eShop's clone on another commit | Give the checkout and restart first; `loop-b.sh` stops before any agent otherwise |
