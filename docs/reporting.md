# Reporting

What a Regression run publishes, how it measures merge readiness and regression health, and what
feeds the history and the coverage page. The code is in `test-tooling/report/`; the workflow steps are in
`.github/workflows/setup-eshop-tests.yml` and `.github/scripts/publish-report.sh`.

```powershell
pnpm report:site   # build the report site from a run's results (configured by environment, below)
```

## What a run publishes

Every Regression run publishes to GitHub Pages (https://rrodriguez25.github.io/eshop-playwright-tests/),
in `runs/<date>-<label>-<run id>-<attempt>/`:

| Folder | What it is |
| --- | --- |
| `summary/` | The run summary, in light or dark mode (the system's, until the reader picks one with the toggle; the choice is remembered): where it ran (Environment, the `environment` input of Setup eShop tests: `Local`, the eShop each shard starts in its runner, until a QA, Release or Production environment is added), the eShop commit (linked in the repository the run tested, `ESHOP_REPOSITORY` in Setup eShop tests: our fork), the shards and the workers per shard, readiness and health, how the critical flows did (a Critical paths passed tile among the run's numbers, the paths passed of all, red when one Failed or is Not tested, linking to the Critical business paths card below Results, Health and Hotspots, built from the catalog rows marked `critical` ([`scenario-catalog.md`](scenario-catalog.md)): the paths passed of all, the share validated and how many are a known defect, failed, not tested or not run; a table of each path's `criticalName`, its behaviour and its status; and, only when a path has a known bug, a failure or no test, Outstanding critical risks, each opening to its business risk and what to do about it: the bug tracking it, the failed test to investigate, or that no `@critical` test claims it. Passed when every one of its tests passed, Failed when any failed, Known bug when one was excused by a present known bug and none failed, Not run when its tests didn't run (a scoped run), Not tested when no `@critical` test claims it, which `check:scenarios` refuses; the headline counts the paths passed. A Show critical tests button sets the Tests table to every `@critical` test, whatever its result. Left out when no `@critical` test ran, and it blocks nothing the verdict doesn't), the run's numbers (Total, Passed, Failed with its flaky ones, Known bugs, Skipped, Total duration), the trend, hotspots per module (a test counts under the module of the row it claims, so a test tagged with every module it touches counts once), the failures by category (under Known bug, the 10 most recently logged bugs the run hit, then how many more, linked to the Bugs page on main), and every test with its error, screenshot, trace and Allure link, in a table that filters by category, module, scenario kind, scenario source, tag (the cross tags: `@critical`, `@smoke`, `@api-contract`) and a search over title, file and claimed rows, with a Reset button back to how the page opens (Failed, no search, every list on All, the first order) (the lists match a test when any row it claims matches: the module list offers its area and each claimed row's module, the kind and source lists its rows' kinds and sources, so a test that claims no row shows only while the kind and source lists are on All), and sorts by test, module, category or time. Only a Regression on main has the Coverage Metrics and Regression runs tabs; a branch Regression or Scoped tests run shows its own summary and reports only. |
| `allure/` | The full Allure report: every test, step and attachment, grouped by module, with Allure's own history and flaky detection. A test's page gets an "All tests" button back to the list (`allure-page.ts`), since Allure 3 has no setting for one. |
| `playwright/` | Playwright's HTML report. It opens in light mode, whatever the system's theme, unless the reader picked Dark in its settings: its dark mode greys the tag colours. |

A run on `main` also updates the shared folders:

| Folder | What it is |
| --- | --- |
| `latest/` | A full copy of the last complete main run's folder: `latest/summary/` is the link to share. |
| `badge/readiness.svg` | The README's badge: `regression · ready · 95.5% health` in green or `blocked · 82.4% health` in red. |
| `badge/critical-flows.svg` | The README's second badge: `critical flows · 4/5 passed`, the summary card's count, green only when every flow passed. A known bug, a failure or a flow not run keeps it red: each is a business risk the run didn't clear. Written with the readiness badge, by a complete run on main. |
| `regressions/` | The Regression runs page: every main run in `summary-history.jsonl` and `incomplete-runs.jsonl`, newest first, with its readiness, health (none for an INCOMPLETE run, which shows its reasons instead), counts, duration and commit, a health bar chart of the complete ones, and links to its summary (only while its folder outlives this publish's `KEEP_DAYS` pruning) and its Actions run. Rebuilt by each main run that adds to either file. |
| `coverage/` | The Coverage Metrics page and `coverage.json`, from the last run that measured it: the scheduled run, or one started by hand on main with "measure coverage" ticked. Below the modules, a Critical business paths card counts the critical paths covered, each counted as its row: Covered (a test that runs and isn't a known bug claims it), Blocked by a known bug, or Not covered. A table lists each path's name, behaviour and coverage, and Outstanding critical risks, the paths not covered, each open to its business risk and the tests claiming it. A path measured before rows had a `criticalName` is named by its first test. A `coverage.json` measured before flows were marked has no `critical` field, and its page no card. |
| `history/` | `summary-history.jsonl` (the trend) and Allure's `history.jsonl`, the last 100 runs each; `coverage-history.jsonl`, the last 120 days, so every window has data however many runs measured it; `incomplete-runs.jsonl`, the last 100 INCOMPLETE main runs, read only by the Regression runs page; `triage-scores.jsonl`, the last 100 Loop B scores. |
| `triage/` | The Loop B triage page: each seeded-faults run Loop B triaged, with its score against the key and its (closed) pull request. Written by the Record triage score workflow, not by a Regression run; linked from the Regression runs page. |
| `bugs/` | The Bugs page: every eShop bug tracked in `data/bugs.json` at the run's commit, newest first, with what found it (mining, writing, Loop B's triage, or manual: logged by a person) and, once fixed, when, by whom (the issue fixer or a developer) and the link to the fix; an obsolete bug (eShop removed the behaviour before it was fixed) shows when it was marked and the change that removed it, and is counted apart from the fixed ones. It also notes how many commits the fork's `main` is ahead of `ESHOP_REF`, counted by the workflow's drift step (`ESHOP_MAIN_AHEAD`); when that count fails, the page says it couldn't check. Its header counts the bugs tracked, found by each step, outstanding (open), fixed and obsolete; quick filters show the open bugs, all or by priority, each with its count, and Status and Module lists narrow the table. Rebuilt by each Regression on main; linked from the Regression runs and Loop B triage pages, and from the summary of a Regression on main. |

Scoped tests publish the same three folders for their selection: readiness, health and the expected
count cover only the tests they selected, and the page is titled `Scoped tests on <branch>`. A
scoped run never changes a shared folder, even when started by hand on main. Why: a selection
says nothing about the whole suite, so it mustn't move the trend, the badge or `latest/`. Runs
older than 14 days are removed from
`runs/`; the shared folders are never pruned.

Every run also uploads a `playwright-report` artifact, kept 14 days: the HTML report,
`known-bugs.json`, `run-results.json` and `run.json`, what the run tested (`run-info.ts`: the eShop
repository and commit, whether it was seeded, and the suite's commit and branch). Loop B reads it
to triage a failed run (`docs/loop-system.md`).

## Health and readiness

A run is measured twice. Why: how well eShop behaves and whether the run found anything new are
different questions; one number answering both either hides known bugs or blocks on bugs only
eShop can fix. Red means something new broke; known bugs stay visible and are never shown as
passes.

- **Regression health** is passed / (passed + failed + present known bugs): a test whose known
  eShop bug was present (`knownBug()`, see the conventions §9) counts as a failure. Skipped tests
  count in neither. A test that failed and then passed on a retry is a pass. It shows floored to
  one decimal (95.56% shows `95.5%`).
- **Merge readiness** is **Ready** when no test failed unexpectedly and **Blocked** otherwise,
  with the count of new failures. There's no threshold: one new failure blocks. A present known
  bug doesn't block: it is an acknowledged failure with an exception. A flaky failure blocks;
  it's still filed as Flaky so the reader knows it may only need a rerun. Why: there's no
  quarantine yet, and calling a failure flaky doesn't make the build work.
- A known bug whose steps passed (`looks-fixed`) doesn't block; the banner lists it under
  "Looks fixed, needs review" until the fix is confirmed (the issue fixer, or Loop B for a fix made
  elsewhere) and marked with `pnpm bugs:fix`.
- The summary's banner shows readiness and health (`Ready · 95.5% health`, "No new failures");
  how they're counted is here, not on the page.
- The suite computes both itself (`verdict.ts`); Allure has no quality gate. The summary page,
  the badge and the workflow's step summary are the only places they appear. Why: Allure's gate
  would fail the report job and can't see known bugs.
- Waiting for a ticket system: blocking on a known bug by its severity, and an owner, target date
  and expiry on each exception. `data/bugs.json` holds none of these.

## Failure categories

Each failure falls in one category, first match wins. Allure shows the same three, but only those
with a test in them: a run with no failures shows Known bug alone.

1. **Known bug**: the test's known eShop bug was present. It passed as expected; it counts as a
   failure in health and doesn't block.
2. **Flaky**: a failure Allure marks flaky from its history: the test's result flipped between
   passing and failing more than once in its recent runs (`status-changes`). A test failing for the
   first time, or with no history, is not flaky. It still counts as failed and blocks. Why not
   Allure's `retry-failure-rate`: it calls a test flaky when over 10% of its recent attempts failed,
   so every new failure was filed as Flaky and none as Not yet triaged.
3. **Not yet triaged**: every other failure.

- The summary computes the categories from the same flags Allure's categories match
  (`allurerc.mjs`), so both reports file a failure the same way. Why: two reports that disagree on
  what failed are worse than one.
- Tests never import Allure. Before `allure generate`, the site builder adds a `module` label from
  the module of the row each result claims (the first claimed row's, else its area tag), keeps only registered tags (`tags.json` and the modules) as Allure tags, a `knownBug` label from the failed `Known bug <id>` step, and links from
  claimed rows to their catalog (instead of the row-id tags `claims()` adds for `--grep`) and from the bug to `data/bugs.json`. Why: Allure stays a reporting
  detail, and `test-tooling/` keeps its allowed imports.
- Why Flaky follows Allure's history and not retries: a test that passed on a retry already passed,
  and a test that keeps flipping between runs is the one that needs attention. Why it still blocks:
  calling a failure flaky doesn't make the build work.

## INCOMPLETE

A run that didn't test what it should shows INCOMPLETE instead of Ready or Blocked, with its reasons:

- `Preflight did not run`: no preflight check ran (or every one was skipped).
- `Preflight failed: <n> check(s) failed`: a static user can't log in or a database doesn't answer,
  so the other failures say nothing about eShop.
- `<k> of <n> shard(s) produced no results`.
- `<got> of <expected> tests reported`: fewer tests than `playwright test --list` counts.
- `No results to measure`: everything was skipped.

An INCOMPLETE run publishes its own folder but adds nothing to the trend's history, latest or the
badge. When no shard reported at all, nothing is published.

- Why: a half-run that happens to pass would otherwise turn the badge green.

An INCOMPLETE Regression on `main` (not a Scoped tests or seeded-faults run) is still listed on the
Regression runs page: it goes in `history/incomplete-runs.jsonl`, which only that page reads, and
shows among the other runs by date with an Incomplete pill, its reasons, its counts and no health.
It stays out of the page's health chart.

- Why: a run that broke halfway is the one worth finding, and leaving it out made the page look as
  if it never ran.

## History

| Run | Trend, latest, badge | Coverage | Allure history |
| --- | --- | --- | --- |
| Scheduled, on `main` | Yes, unless INCOMPLETE | Yes, even when INCOMPLETE | Yes, unless INCOMPLETE |
| By hand, on `main` | Yes, unless INCOMPLETE | Only with "measure coverage" ticked, even when INCOMPLETE | Yes, unless INCOMPLETE |
| By hand, on another branch | No | No, even with the box ticked | No: it reads a copy of main's |
| Seeded faults, by hand on `main` or a branch | No, even on `main` | No, even on `main` | No: it reads none |

- A branch run is labelled `regression-<branch>` and its summary says "main's trend; this run is not
  in it".
- A seeded-faults run ([`seeded-faults.md`](seeded-faults.md)) tests an eShop with faults planted
  on purpose, on `main` or any branch. It is labelled `regression-seeded` on `main` and
  `regression-seeded-<branch>` elsewhere, titled `Regression with seeded faults on <branch>`, queues
  apart so it never cancels main's daily run, runs without retries, and its summary says "Seeded faults run: no history, so nothing
  is marked flaky". Why no history: main's would file some seeded failures as Flaky, and every one
  of them is there to be triaged.
- Why only main: the trend answers "is main getting better?"; a branch that never merges must not
  move it. Why only the scheduled run measures coverage: one measurement a day, at a known time,
  makes the line chart comparable. The "measure coverage" box on a manual run is for when the
  schedule misses: GitHub can delay or drop scheduled runs. Tick it at most once a day.

## Coverage

- Measured from the scenario catalog, not from the run: a row is covered when a test claims it,
  as `pnpm scenarios:report` counts it. A failing test still covers its row; a skipped test or one
  blocked by a known bug doesn't.
- **Screens** and **endpoints**: the share of each module's reachable inventory items named by at
  least one covered row, from any module's catalog. Items marked unreachable are left out.
- **Scenarios**: the UI and API tests the catalog owes, covered. For the whole suite this is the
  **Scenario Coverage** tile, first and larger in the top row (the percent, its rating, and the UI
  and API parts), with the smaller Screens and Endpoints tiles on its right; per module, the
  Scenarios and Rating columns. The rating: **High** 80% and over, **Moderate** 50–79%, **Low**
  under 50%, **No catalog** when nothing is owed.
- **Modules** and **By module** come next and show the latest measurement only. Modules is ordered
  by scenario coverage, highest first, with modules that have no catalog last; By module keeps the
  module list's order.
- **Coverage Trend:** a card shows how Scenario Coverage, all modules, moved over the last 3, 7
  and 15 days. Today's figure is the Scenario Coverage tile, so the card doesn't repeat it; each
  window shows its from → to percents.
  - Each window compares today with the newest day at least that many days earlier. When the
    history is shorter, it compares with the oldest day and says "since <date> (first)". With no
    earlier day, it says "No earlier measurement".
  - A change is in percentage points, written "pts", green up and red down. Beside it are the
    counts before and after: **Tests count**, the tests in the suite as the run's `playwright test
    --list` counts them (every project, claiming rows or not, skipped included, a test generated
    in a loop once per value), and **Scenarios Count**, all the scenarios the catalog owes. A note
    says what moved: "more scenarios tested",
    "fewer scenarios tested (tests skipped, removed or blocked)", "catalog grew", "rows retired",
    or both. Net counts only. Why: coverage falls when the catalog grows, even with no test lost,
    and the note says which it was; the test count shows the suite growing even when a new test
    covers a scenario that already had one.
  - A count starts from the window's baseline day. When that day was measured before the count
    was recorded, it starts from the first later day that has it and says "since <date>"; when
    that is today, it shows today's figure alone, "(first counted <date>)", with no note. Why:
    old measurements never gain a count, so a window reaching back to one would otherwise show
    "—" until it slid past it, 15 days for the longest. Today without a count shows "—".
- **Suite Growth:** one graph, one point per day, of Scenarios Count and Tests count, with a 3, 7
  or 15 day switch (7 without JavaScript) and a checkbox per line that shows or hides it in every
  range (without JavaScript both lines show). Tests count is the run's expected count, what
  `playwright test --list` printed before the shards started: every project (preflight and
  database checks too), and a test generated in a loop once per value, so it matches the total on
  the run summary. Only a full Regression on `main` measures coverage, so it's always the whole
  suite. A day counts once, with its last measurement, since a manual "measure coverage" run can
  add a second one. Why no percent graph: the tiles and Coverage Trend already say where coverage
  stands and how it moved.

## A full Regression on a branch

Run **Regression** from the Actions tab and pick the branch. It runs the whole suite and publishes
`runs/<date>-regression-<branch>-…/summary/`, linked from the run's summary page, without touching
main's history. Scoped tests have no "full" option: a full run is a Regression.

## Building the site locally

With eShop running:

```powershell
$env:CI = '1'
pnpm exec playwright test tests/api/catalog-health.api.spec.ts --reporter=blob,allure-playwright
pnpm exec playwright merge-reports --reporter=./test-tooling/report/reporter.ts blob-report
# report:site reads one subfolder per shard: move allure-results into <dir>\shard-1 first
$env:SITE_DIR = "$env:TEMP\site"; $env:RUN_FOLDER = 'runs/local'; $env:SITE_URL = 'http://localhost:8080'
$env:EXPECTED_TESTS = '<tests that ran>'; $env:SHARDS = '1'; $env:SHARDS_REPORTED = '1'
$env:ALLURE_RESULTS_DIR = '<dir>'; $env:GITHUB_REF = 'refs/heads/main'; $env:GITHUB_EVENT_NAME = 'schedule'
pnpm report:site
pnpm dlx http-server "$env:TEMP\site" -p 8080
```

`GITHUB_REF` and `GITHUB_EVENT_NAME` decide what the run may change, as in the History table: set
another branch to see a branch run.
