# Reporting

What a Regression run publishes, how it decides go or no-go, and what feeds the history and the
coverage page. The code is in `test-tooling/report/`; the workflow steps are in
`.github/workflows/setup-eshop-tests.yml` and `.github/scripts/publish-report.sh`.

```powershell
pnpm report:site   # build the report site from a run's results (configured by environment, below)
```

## What a run publishes

Every Regression run publishes to GitHub Pages (https://rrodriguez25.github.io/eshop-playwright-tests/),
in `runs/<date>-<label>-<run id>-<attempt>/`:

| Folder | What it is |
| --- | --- |
| `summary/` | The run summary, in light or dark mode (the system's, until the reader picks one with the toggle; the choice is remembered): where it ran (Environment, the `environment` input of Setup eShop tests: `Local`, the eShop each shard starts in its runner, until a QA, Release or Production environment is added), the eShop commit, the verdict, the run's numbers, the trend, hotspots per module, the failures by category, and every test with its error, screenshot, trace and Allure link. |
| `allure/` | The full Allure report: every test, step and attachment, grouped by module, with Allure's own history and flaky detection. A test's page gets an "All tests" button back to the list (`allure-page.ts`), since Allure 3 has no setting for one. |
| `playwright/` | Playwright's HTML report. It opens in light mode, whatever the system's theme, unless the reader picked Dark in its settings: its dark mode greys the tag colours. |

A run on `main` also updates the shared folders:

| Folder | What it is |
| --- | --- |
| `latest/` | A full copy of the last complete main run's folder: `latest/summary/` is the link to share. |
| `badge/readiness.svg` | The README's badge: `GO 96%` in green or `NO-GO 82.4%` in red. |
| `coverage/` | The Coverage Metrics page and `coverage.json`, from the last run that measured it: the scheduled run, or one started by hand on main with "measure coverage" ticked. |
| `history/` | `summary-history.jsonl` (the trend) and Allure's `history.jsonl`, the last 100 runs each; `coverage-history.jsonl`, the last 120 days, so the 90-day window has data however many runs measured it. |

Scoped tests publish the same three folders for their selection: the verdict and the expected
count cover only the tests they selected, and the page is titled `Scoped tests on <branch>`. A
scoped run never changes a shared folder, even when started by hand on main. Why: a selection
says nothing about the whole suite, so it mustn't move the trend, the badge or `latest/`. Runs
older than 14 days are removed from
`runs/`; the shared folders are never pruned.

## The gate

- The pass rate is passed / (passed + failed). Skipped tests and tests whose known eShop bug was
  present (`knownBug()`, see the conventions §9) count in neither.
- A test that failed and then passed on a retry is a pass.
- GO at 90% or more, NO-GO below. The rate shows floored to one decimal, so a rate under 90% never
  shows as 90% (89.96% shows `89.9%`).
- The summary's banner shows only the rate and the verdict (`96% · GO`, Ready to release); how
  the rate is counted is here, not on the page.
- The suite computes the gate itself (`verdict.ts`); Allure has no quality gate. The summary page
  and the badge are the only places the verdict appears. Why: Allure's gate would fail the report
  job on NO-GO and can't see known bugs.
- Why 90% and known bugs excluded: 90% says the build is usable while the suite still has rough
  edges, and a bug eShop hasn't fixed would otherwise fail every run.

## Failure categories

Each failure falls in one category, first match wins. Allure shows the same three, but only those
with a test in them: a run with no failures shows Known bug alone.

1. **Known bug**: the test's known eShop bug was present. It passed as expected and isn't counted
   in the gate.
2. **Flaky**: a failure Allure marks flaky from its history (the test's results flip between runs,
   `retry-failure-rate`). It still counts as failed in the gate.
3. **Not yet triaged**: every other failure.

- The summary computes the categories from the same flags Allure's categories match
  (`allurerc.mjs`), so both reports file a failure the same way. Why: two reports that disagree on
  what failed are worse than one.
- Tests never import Allure. Before `allure generate`, the site builder adds a `module` label from
  each result's area tag, keeps only registered tags (`tags.json` and the modules) as Allure tags, a `knownBug` label from the failed `Known bug <id>` step, and links from
  claimed rows to their catalog (instead of the row-id tags `claims()` adds for `--grep`) and from the bug to `data/bugs.json`. Why: Allure stays a reporting
  detail, and `test-tooling/` keeps its allowed imports.
- Why Flaky follows Allure's history and not retries: a test that passed on a retry already passed,
  and a test that keeps flipping between runs is the one that needs attention. Why it still fails
  the gate: calling a failure flaky doesn't make the build work.

## INCOMPLETE

A run that didn't test what it should shows INCOMPLETE instead of a verdict, with its reasons:

- `Preflight did not run`: no preflight check ran (or every one was skipped).
- `Preflight failed: <n> check(s) failed`: a static user can't log in or a database doesn't answer,
  so the other failures say nothing about eShop.
- `<k> of <n> shard(s) produced no results`.
- `<got> of <expected> tests reported`: fewer tests than `playwright test --list` counts.
- `No results count toward the gate`: everything was skipped or a known bug.

An INCOMPLETE run publishes its own folder but adds nothing to history, latest or the badge. When no
shard reported at all, nothing is published.

- Why: a half-run that happens to pass would otherwise turn the badge green.

## History

| Run | Trend, latest, badge | Coverage | Allure history |
| --- | --- | --- | --- |
| Scheduled, on `main` | Yes, unless INCOMPLETE | Yes, even when INCOMPLETE | Yes, unless INCOMPLETE |
| By hand, on `main` | Yes, unless INCOMPLETE | Only with "measure coverage" ticked, even when INCOMPLETE | Yes, unless INCOMPLETE |
| By hand, on another branch | No | No, even with the box ticked | No: it reads a copy of main's |

- A branch run is labelled `regression-<branch>` and its summary says "main's trend; this run is not
  in it".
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
  **Overall Coverage Score** tile (the percent, its rating, and the UI and API parts); per module,
  the Scenarios and Rating columns. The rating: **High** 80% and over, **Moderate** 50–79%,
  **Low** under 50%, **No catalog** when nothing is owed.
- **Coverage Trend:** a card shows how the Overall Coverage Score, all modules, moved over the last
  7, 30 and 90 days. Today's figure is the Overall Coverage Score tile above it, so the card
  doesn't repeat it; each window shows its from → to percents.
  - Each window compares today with the newest day at least that many days earlier. When the
    history is shorter, it compares with the oldest day and says "since <date> (first)". With no
    earlier day, it says "No earlier measurement".
  - A change is in percentage points, written "pts", green up and red down. Beside it are the
    counts before and after: **Tests**, the tests in the suite as the run's `playwright test
    --list` counts them (every project, claiming rows or not, skipped included, a test generated
    in a loop once per value), and **Scenarios**, all the scenarios the catalog owes. A note says what moved: "more scenarios tested",
    "fewer scenarios tested (tests skipped, removed or blocked)", "catalog grew", "rows retired",
    or both. Net counts only. Why: coverage falls when the catalog grows, even with no test lost,
    and the note says which it was; the test count shows the suite growing even when a new test
    covers a scenario that already had one.
  - A count starts from the window's baseline day. When that day was measured before the count
    was recorded, it starts from the first later day that has it and says "since <date>"; when
    that is today, it shows today's figure alone, "(first counted <date>)", with no note. Why:
    old measurements never gain a count, so a window reaching back to one would otherwise show
    "—" until it slid past it, 90 days for the longest. Today without a count shows "—".
- **Graphs:** two cards, one point per day, each with a few sentences under its title saying what
  its lines measure, its own 7, 30 or 90 day switch (30 without JavaScript), and a checkbox per
  line that shows or hides it in every range (without JavaScript all lines show):
  - **Coverage Over Time:** the Screens, Endpoints and Scenarios percentages.
  - **Suite Growth:** the counts of scenarios the catalog owes and of tests. Tests is the run's
    expected count, what `playwright test --list` printed before the shards started: every
    project (preflight and database checks too), and a test generated in a loop once per value,
    so it matches the total on the run summary. Only a full Regression on `main` measures
    coverage, so it's always the whole suite.

  Counts get a card of their own. Why: on the percent graph they would need a second scale, and
  where a count line sat against the percent lines would mean nothing. Scenarios with a test stay
  out of Suite Growth, since Coverage Over Time shows them. A day counts once, with its last
  measurement, since a manual "measure coverage" run can add a second one.
- **Modules** and **By module** show the latest measurement only. Modules is ordered by scenario
  coverage, highest first, with modules that have no catalog last; By module keeps the module
  list's order.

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
