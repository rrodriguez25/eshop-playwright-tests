# Seeded Faults

A seeded-faults run is a Regression against an eShop with faults planted on purpose, each with a
real cause, so the report shows real failures to triage and Loop B has work whose answers are
known. Main's Regression is green apart from known bugs, so without them there is nothing
untriaged to show.

Why real faults and not failures faked in the tests: a test made to "find a bug" when eShop is
right is a broken test, so triaging it proves nothing. A seeded fault has a real cause, so the
suite catching it and Loop B classifying it both mean something. The same run shows the suite
catches bugs it didn't know were coming (fault seeding, the idea behind mutation testing).

## The faults

| Id | Kind | Made by | Fails |
| --- | --- | --- | --- |
| `seeded-line-total` | eShop bug | The fork's `seeded-faults` branch: the cart's line total shows the unit price, whatever the quantity (`CartPage.razor`) | `Basket - Line total is unit price times quantity` |
| `seeded-continue-shopping` | Test issue | The same branch: the cart's Continue shopping link is renamed Keep shopping, a deliberate product change, so eShop is right and the test is out of date | `Basket - Continue shopping opens the catalog` |
| `seeded-order-processor-down` | Environment | The Regression workflow: the step `Stop OrderProcessor (seeded faults)` stops eShop's background service once eShop is up, so no order leaves Submitted. Logins and databases still work, so preflight passes | The 11 ordering tests that wait for an order to move on, and the 7 Webhooks tests that wait for an order to be paid or shipped |

`data/seeded-faults.json` is the answer key: each fault's kind, its cause and the exact titles of
the tests it fails. `pnpm check:seeded` checks it (CI runs it): every listed title must be one test
in the suite, so renaming a test can't quietly make the key wrong. It can't see a new test a fault
also breaks: the first Loop B run found 7 Webhooks tests, written after the key, failing with the
order processor stopped. So when a seeded run fails a test the key doesn't list, and the test
depends on what a fault breaks, add it to that fault's tests. The score lists such failures as
extra, and they keep a fault's grouping from counting as exact.

The key is for scoring Loop B's triage of a seeded run. Loop B must not read it while it triages.

## Running one

Actions → Regression → Run workflow, on `main` or any branch, with **Seed faults** ticked. It:

- checks out `ESHOP_SEEDED_REF` (the head of the fork's `seeded-faults` branch) instead of
  `ESHOP_REF`, both in `.github/workflows/setup-eshop-tests.yml`;
- stops `OrderProcessor` after eShop is up, failing the run if there's nothing to stop or it comes
  back;
- runs with no retries. The faults fail every time, so retries add nothing. With 2 retries, the
  ordering tests that each wait 330 s for a status change would push a shard past its 45 minutes;
- reads no Allure history, so nothing is marked Flaky and every seeded failure shows as Not yet
  triaged. The summary is titled `Regression with seeded faults on <branch>` and says history is
  off;
- publishes only its own run folder, labelled `regression-seeded` on `main` and
  `regression-seeded-<branch>` elsewhere, and changes nothing shared: no history, latest, badge or
  coverage, even on `main` (`docs/reporting.md`, History). A seeded run fails on purpose, so it
  must never reach main's trend, badge or coverage; the report code (`publishPlan`) makes sure it
  doesn't, whatever branch it ran on;
- queues apart from other Regression runs on its branch, so on `main` it never cancels the daily
  scheduled run, nor the other way round.

With no retries an ordinary flaky test can fail too. Compare the failures with the key and name any
other failure, don't hide it.

## Adding a fault

1. A fault made in eShop: one commit on the fork's `seeded-faults` branch, its subject starting
   `seed: `, its message saying it must never be merged into `main`. An environment fault: a step
   in `setup-eshop-tests.yml` that runs only when `seed_faults` is ticked and fails loudly when it
   can't make the fault.
2. Move `ESHOP_SEEDED_REF` to the branch's new head.
3. Add the fault to `data/seeded-faults.json`: kind, cause (the commit's subject and file, or the
   step's name), and every test it fails. Run `pnpm check:seeded`.
4. Run a seeded Regression on a branch and compare its failures with the key.

A fault never changes a test: the suite as it stands must catch it.

## When ESHOP_REF moves

The seeded branch sits on `ESHOP_REF`. When that moves (a merged fix, an update from upstream):

Upstream changes reach the fork only when it is synced with `dotnet/eShop`. Every sync is followed
by a catch-up: one suite pull request that moves `ESHOP_REF` to the fork's `main` and does the
steps below, with a Regression run and a seeded Regression run on its branch. Until then the
suite tests the old commit, and the Bugs page says how many commits the fork's `main` is ahead.

1. Rebase `seeded-faults` onto the new `ESHOP_REF` in the fork clone and push it
   (`git push --force-with-lease origin seeded-faults`: this branch only, never `main`).
2. Move `ESHOP_SEEDED_REF` to its new head. The key names commits by subject, so it stays as it is.
3. Check the pins: `pnpm eshop:pins` passes.
4. Run a seeded Regression and compare its failures with the key.
