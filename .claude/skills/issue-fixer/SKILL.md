---
name: issue-fixer
description: Use when a person names an open bug from data/bugs.json to fix in the eShop fork, or when a fork pull request fixing a logged bug has merged and the suite must catch up with it (pins, seeded faults, knownBug wrappers, the bug record).
---

# Issue fixer

## Overview

A person names one open bug id. The fix happens in two sittings, never one:

1. **The fork:** reproduce the bug, add eShop's own test and watch it fail, fix it, prove it with
   the suite, then open a pull request in `rrodriguez25/eShop`. The person reviews and merges it.
2. **The suite, after that merge:** one pull request that moves the pins, rebases the seeded
   faults, removes every wrapper of the bug and records the fix. Its Scoped tests run is the proof.

Nothing in the suite changes before the fork PR merges. Unwrapping early leaves a commit that fails
CI against the pinned eShop, and a fork PR that changes during review would leave the suite
proving a fix that isn't the merged one.

The conventions (`docs/playwright-conventions.md`, §9 for known bugs, §12 for checks) and
`docs/seeded-faults.md` ("When ESHOP_REF moves") apply. This skill is the procedure and doesn't
repeat them.

**Never merge,** push to either repository's `main`, or change `dotnet/eShop`. The only
force-push is `--force-with-lease` to the fork's `seeded-faults`.

## Where things are

- The fork clone: `ESHOP_SOURCE_DIR` in `.env` (`C:\GitHub\eShop` on the author's machine), with
  `origin` the fork. Work on a branch there; the person's `main` stays as it is.
- eShop's tests: `tests/<Service>.FunctionalTests` (an API's behaviour, against Postgres in Docker)
  and `tests/<Service>.UnitTests` (domain and handler logic), in the fork.
- The bug: its entry in `data/bugs.json`, and its wrappers: `git grep -n "knownBug('<id>'" tests`.
  A wrapper inside a loop is one call but several tests; the known-bugs report lists them all.

## Sitting 1: the fix, in the fork

1. **Check the pins:** `pnpm eshop:pins` must pass. If the fork's `main` is ahead of `ESHOP_REF`,
   stop: a catch-up comes first (`docs/seeded-faults.md`), so this fix isn't mixed with upstream's
   changes.
2. **Read the bug:** its expected, actual and source, each wrapping test, and eShop's source at
   the lines it names. Find the cause, not only the line.
3. **Reproduce it before any edit,** against eShop on the fork's `main`: run the wrapping specs
   headless and read `test-results/known-bugs.json`. The bug must be `present`. A direct request
   (`curl`) showing the wrong answer is a useful second look. If it doesn't reproduce, stop and
   say so: the bug may be fixed already, or the test may not reach it.
   - Never pass `--reporter`: it replaces the configured reporters, and the known-bugs report
     isn't written.
   - Then stop eShop. While it runs from the clone it locks the services' build output, and
     `dotnet test` fails to build ("The file is locked by: Catalog.API").
4. **Branch** `fix/<bug id>` from `origin/main` in the fork clone.
5. **eShop's test first.** Add a test to the project that fits (a Functional test for an API's
   status or body, a Unit test for logic), asserting the behaviour the bug's `expected` states.
   Run it (`dotnet test tests/<Project>`) and **watch it fail for the bug's reason**. A test that
   passes before the fix proves nothing: fix the test. Where no project fits (a Blazor page's
   markup, a script in `wwwroot`), say so in the PR; the suite's test is then the only proof.
6. **The fix:** the bug's cause, in eShop's style, and nothing else.
   - Where one cause shows on several endpoints or pages (a request type shared by several
     endpoints), fix it everywhere it shows and say so in the PR body.
   - Other bugs nearby stay as they are: one bug per fix.
   - Run eShop's tests for every project touched. All pass, the new test included.
7. **Build side effects:** `dotnet build` rewrites `src/Catalog.API/Catalog.API.json` and
   `Catalog.API_v2.json` with other line endings. Restore them (`git checkout -- <file>`) before
   committing, unless the fix changes the API's contract on purpose.
8. **Prove it with the suite:** stop the running eShop, start it from the fix branch, and run
   every spec holding a wrapper, headless, `--repeat-each=2` (3 when the bug was intermittent).
   - The known-bugs report must say `looks-fixed` for every one of the bug's tests, in every
     repeat.
   - No other test in those specs may fail.
   - Leave the wrappers in: this run proves the fix with the suite as it is.
9. **Stop eShop and clean up:** stopping the AppHost from a session kills it without Aspire's
   shutdown, so its session containers keep running (`redis-…`, `mobile-bff-…`, created by this
   run): remove them with `docker rm -f`. The persistent Postgres and RabbitMQ (`postgres-<hash>`,
   `eventbus-<hash>`, one pair per clone path) stay: eShop reuses them. Leave containers another
   run started alone. Restore the OpenAPI JSON again if the restart rebuilt it.
10. **Open the fork PR:** commit, push `fix/<bug id>`, then
    `gh pr create --repo rrodriguez25/eShop --base main --draft`. The title is the bug's title.
    The body:
    - the bug id, with Expected, Actual and Source each on its own sub-bullet;
    - the cause, and the fix (and every place it covers, when more than the title);
    - eShop's test, and that it failed before the fix;
    - the suite's result: the specs, `--repeat-each`, and `looks-fixed` for each test.

    The fork's CI runs on it. Switch the clone back to `main` (`git switch main`), so the
    person's eShop runs what the suite tests.
11. **Show the suite passing in CI,** so the person sees it before merging: a local run is proof
    only to you. Push a suite branch `verify/<bug id>` from the suite's `main` whose one commit
    sets `ESHOP_REF` in `setup-eshop-tests.yml` to the fix commit, then
    `gh workflow run regression.yml --ref verify/<bug id>`. A branch run publishes its own report
    and adds nothing to `main`'s history. The wrappers are still in, so the run passes, with
    `looks-fixed` for each of the bug's tests and `present` for the other bugs. Add the run's
    link to the fork PR. Never open a PR for the branch; delete it once the fork PR merges.
    **Hand the fork PR to the person to review, mark ready and merge,** and stop.

## Sitting 2: the suite, after the fork PR merged

One branch `fix/<bug id>` from the suite's `main`, one pull request to `main`.

1. **Move the pins** (`docs/seeded-faults.md`, "When ESHOP_REF moves"):
   - `ESHOP_REF` in `.github/workflows/setup-eshop-tests.yml` to the fork's merge commit (the
     fork's `main` after `git fetch`).
   - Rebase `seeded-faults` onto it in the fork clone, then
     `git push --force-with-lease=seeded-faults:<old head> origin <new head>:refs/heads/seeded-faults`.
     **A rebase conflict stops the session:** it means the fix touches a file a seeded fault
     changes, and the person decides how the fault should look now.
   - `ESHOP_SEEDED_REF` to the rebased head.
   - `pnpm eshop:pins` passes.
2. **Unwrap every wrapper** of the bug: remove each `knownBug('<id>', async () => { … })` call and
   its comment line, keeping the steps inside as plain steps. Keep the `knownBug` import if other
   wrappers use it. Never change an assertion.
3. **Record:** `pnpm bugs:fix <id> --by issue-fixer --fix <fork PR url>`. Review the diff of
   `data/bugs.json`: status, `fixedOn`, `fixedBy` and `fix`, nothing else.
4. **Checks:** §12, then the changed specs `--repeat-each=2` against eShop started from the fork's
   new `main`. They pass with no wrapper.
5. **Open the suite PR** (draft) with:
   - the bug, with Expected, Actual and Source on their own sub-bullets;
   - the fork PR's link;
   - the pin move, from and to;
   - the seeded rebase, from and to.
6. **The proof is the PR's Scoped tests run.** A PR that changes CI files and specs runs
   `--only-changed` in 2 shards, so the unwrapped specs run against the new `ESHOP_REF`. Check
   the plan job's log says `--only-changed`, and that the tests pass.
7. **Run a seeded Regression on the branch** (`docs/seeded-faults.md`, "When ESHOP_REF moves",
   step 4): `gh workflow run regression.yml --ref fix/<bug id> -f seed_faults=true`. Its failures
   must be exactly the tests `data/seeded-faults.json` lists, no more and no fewer: the rebase and
   the unwrap can change which tests catch a fault. Any difference stops the session: say which
   tests and which fault, and let the person decide whether the key or the fault changes. Then
   hand the PR to the person.

## Stop and say so

- `pnpm eshop:pins` fails before the fix.
- The bug doesn't reproduce.
- eShop's new test passes before the fix, and you can't see why.
- The suite's test looks wrong: the bug is in the test, not eShop. Don't weaken it to pass.
- The fix needs more than the bug's cause (a design change, another bug fixed first).
- A seeded rebase conflicts.
- The seeded Regression fails tests the key doesn't list, or passes tests it does.

## Never

- Merge, or push to either repository's `main`.
- Change `dotnet/eShop`.
- Resolve a seeded rebase conflict alone.
- Fix more than the one bug.
- Weaken or rewrite the suite's test to make it pass.

## Rationalizations

From a baseline run without this skill:

| Thought | Instead |
| --- | --- |
| "I can see the bug in the code, no need to reproduce it" | A `present` result before the edit is what makes the later `looks-fixed` mean something |
| "I'll write the fix and its test together and run them once" | The test runs first and fails; a test never seen failing may not test the bug |
| "I'll unwrap the suite's tests now, to save a sitting" | Nothing in the suite changes before the fork PR merges |
| "The rebase should be clean, no need to say what happens if it isn't" | A conflict stops the session; the person decides |
| "A plain Regression run on the branch proves it" | The Scoped tests run on the suite PR does, with the unwrapped specs and the new pin; the seeded Regression then checks the key |

From the first fix:

| Thought | Instead |
| --- | --- |
| "`--reporter=line` keeps the output short" | It drops the known-bugs report; read the default output's tail instead |
| "eShop can keep running while I build its tests" | Stop it first: the running services lock their build output |
| "Stopping the AppHost cleaned everything up" | Its session containers are still running; remove the ones this run created |
