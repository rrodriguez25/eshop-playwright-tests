---
name: issue-fixer
description: Use when a person names an open bug from data/bugs.json to fix in the eShop fork, or when a fork pull request fixing a logged bug has merged and the suite must catch up with it (pins, seeded faults, knownBug wrappers, the bug record).
---

# Issue fixer

## Overview

A person names one open bug id. The fix happens in two sittings, never one:

1. **Before the fork merge:** reproduce the bug, add eShop's own test and watch it fail, fix it,
   and open a pull request in `rrodriguez25/eShop`. Then open the suite's pull request: it pins
   `ESHOP_REF` to the fix commit and removes every wrapper of the bug, and its CI runs against
   the fix. That run is what the person checks before merging the fork PR: a test still hitting
   the bug fails it, and so does anything the fix broke elsewhere.
2. **After the fork merge:** the same suite PR moves the pins to the merged commit, rebases the
   seeded faults and records the fix. The person merges it.

The suite PR never merges while `ESHOP_REF` is the unmerged fix commit: `main` would test a
commit the fork's `main` doesn't have. When the fork PR changes during review, the suite PR's pin
follows its new head and CI runs again.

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
11. **Open the suite PR,** one branch `fix/<bug id>` from the suite's `main`:
    - `ESHOP_REF` in `.github/workflows/setup-eshop-tests.yml` to the fix commit (the fork
      branch's head). `pnpm eshop:pins` fails now, saying `ESHOP_REF` isn't the fork's `main`:
      expected until the fork PR merges.
    - **Unwrap every wrapper** of the bug: remove each `knownBug('<id>', async () => { … })` call
      and its comment line, keeping the steps inside as plain steps. Keep the `knownBug` import
      if other wrappers use it. Never change an assertion.
    - §12's checks, then the changed specs `--repeat-each=2` against eShop from the fix branch.
      They pass with no wrapper.
    - Open it as a draft, its body: the bug (Expected, Actual and Source each on its own
      sub-bullet), the fork PR's link, the pin move from and to, and "Merge only after the fork
      PR; sitting 2 moves the pin to the merged commit".
12. **The proof, in CI, on the suite PR:**
    - Its Scoped tests run: a PR that changes CI files and specs runs `--only-changed` in 2
      shards. Check the plan job's log says `--only-changed`, and that the tests pass.
    - The bug's module, for what the fix could break around it: a Scoped tests run on the branch
      with the module's checkbox, `gh workflow run scoped-tests.yml --ref fix/<bug id> -f <module>=true -f smoke=false`
      (the bug's `module` in `data/bugs.json`). It runs every test tagged with the module: its API
      and UI tests, and other modules' tests that touch it. Tick each module the fix's diff
      touches when it reaches more than one service. It passes, with the other bugs still
      `present`. Not the whole suite: the daily Regression on `main` covers the rest.

    Add both runs' links to the fork PR. **Hand both PRs to the person:** the fork PR to review,
    mark ready and merge once the runs are green; the suite PR waits for sitting 2.

## Sitting 2: the suite PR, after the fork PR merged

On the suite PR's branch `fix/<bug id>`:

1. **Catch up with the suite's `main`** when it moved since sitting 1 (another pull request
   merged): `git merge origin/main` into `fix/<bug id>` and push. A merge, never a rebase: the
   branch is already pushed, and a rebase would need a force-push. A conflict in `data/bugs.json`
   keeps both sides' entries.
2. **Move the pins** (`docs/seeded-faults.md`, "When ESHOP_REF moves"):
   - `ESHOP_REF` to the fork's merge commit (the fork's `main` after `git fetch`).
   - **The fork clone must be clean before the rebase:** `git status --short` lists nothing. Running
     or building eShop since sitting 1 rewrites the OpenAPI JSON (sitting 1, step 7): restore those
     files. Anything else uncommitted is the person's: stop and ask.
   - Rebase `seeded-faults` onto it in the fork clone, then
     `git push --force-with-lease=seeded-faults:<old head> origin <new head>:refs/heads/seeded-faults`.
     **A rebase conflict stops the session:** it means the fix touches a file a seeded fault
     changes, and the person decides how the fault should look now.
   - `ESHOP_SEEDED_REF` to the rebased head.
   - `pnpm eshop:pins` passes.
   - **Bring the clone's `main` up to the fix:** `git switch main`, then
     `git merge --ff-only origin/main`, so the person's eShop runs the merged fix. If it can't
     fast-forward, `main` has the person's own commits: leave it and say so.
3. **Record:** `pnpm bugs:fix <id> --by issue-fixer --fix <fork PR url>`. Review the diff of
   `data/bugs.json`: status, `fixedOn`, `fixedBy` and `fix`, nothing else.
4. **Push, and check the Scoped tests run** passes again against the merged commit.
5. **Run a seeded Regression on the branch** (`docs/seeded-faults.md`, "When ESHOP_REF moves",
   step 4): `gh workflow run regression.yml --ref fix/<bug id> -f seed_faults=true`. Its failures
   must be exactly the tests `data/seeded-faults.json` lists, no more and no fewer: the rebase and
   the unwrap can change which tests catch a fault. Any difference stops the session: say which
   tests and which fault, and let the person decide whether the key or the fault changes.
6. **Update the PR body** with the seeded rebase, from and to, and the seeded run's link; mark it
   ready and hand it to the person to merge.

## Stop and say so

- `pnpm eshop:pins` fails before the fix.
- The bug doesn't reproduce.
- eShop's new test passes before the fix, and you can't see why.
- The suite's test looks wrong: the bug is in the test, not eShop. Don't weaken it to pass.
- The fix needs more than the bug's cause (a design change, another bug fixed first).
- A seeded rebase conflicts.
- The fork clone has uncommitted changes other than the rebuilt OpenAPI JSON.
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
| "I'll unwrap the suite's tests now, to save a sitting" | Unwrap only once the fork PR exists, on a suite PR pinned to its fix commit, and never merge that PR before the fork's |
| "The rebase should be clean, no need to say what happens if it isn't" | A conflict stops the session; the person decides |
| "The suite passed locally, the person can merge the fork PR" | A local run is proof only to you: the suite PR's CI runs against the fix commit are what the person checks |

From the first fix:

| Thought | Instead |
| --- | --- |
| "`--reporter=line` keeps the output short" | It drops the known-bugs report; read the default output's tail instead |
| "eShop can keep running while I build its tests" | Stop it first: the running services lock their build output |
| "Stopping the AppHost cleaned everything up" | Its session containers are still running; remove the ones this run created |
