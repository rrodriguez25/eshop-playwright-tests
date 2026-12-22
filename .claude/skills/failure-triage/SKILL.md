---
name: failure-triage
description: Use when a Regression run of this suite failed and each failure needs a verdict (test out of date, eShop bug, or environment), when failures must be grouped by cause, or when deciding what a test writer should change after a CI failure.
---

# Failure triage

## Overview

Triage turns a failed run into findings: one per cause, each with a kind, its tests, the cause,
the evidence and a confidence. A test writer acts on test issues and eShop bugs; a person handles
environment findings. Triage reads and reruns; it never edits, commits or uses git.

| Kind | It means | What follows |
| --- | --- | --- |
| `test-issue` | The test is wrong and eShop is right. Set `testIssue`: `outdated` when eShop changed on purpose and the test still expects the old behaviour; `unreliable` when the test passes or fails against the same eShop depending on its own timing, waiting or data shared with parallel tests | The writer updates the test to eShop's new behaviour (`outdated`), or fixes its waiting or its data (`unreliable`) |
| `eshop-bug` | eShop does the wrong thing | The writer logs the bug (`pnpm bugs:add`) and wraps the failing step in `knownBug` |
| `environment` | The run's setup: a service down, infrastructure, CI conditions; not eShop's code or the test | Report only: what a person should check or fix |

Only failures with outcome `unexpected` are triaged. A known bug that showed (`expected`) is
already logged in `data/bugs.json`, and a test that passed on a retry (`flaky`) isn't audited. An
`unreliable` test issue is one that failed every attempt in this run, with the history or your
reruns showing it doesn't always.

**Core principle:** every verdict rests on evidence you can cite: a log line, eShop file:line, the
error, a rerun's result, history. What you couldn't verify lowers the confidence; it never turns
into a confident guess.

## The evidence

Your prompt names an evidence folder:

| File | Use it for |
| --- | --- |
| `failures.md` | The failures: title, file:line, status, error, steps, evidence files. Start here |
| `run-results.json` | Every test in the run: what **passed** in the same area is as telling as what failed |
| `known-bugs.json` | Which logged bugs showed in this run |
| `playwright-report/data/` | Screenshots, `error-context` `.md` files (the page's accessibility snapshot at the failure), traces |
| `eshop-log-<n>/` | eShop's logs from shard `<n>` (Aspire's CLI logs) |
| `history/summary-history.jsonl` | Main's past runs: each module's passed, failed and flaky counts |
| `history/history.jsonl` | Allure's per-test history on main: whether a test has failed or flipped before |
| `eshop/` | eShop's source at exactly the commit the run tested |

The suite itself is your checkout: the specs, page objects, services, `data/bugs.json` and the
scenario catalogs (`test-tooling/scenarios/`).

## Procedure

1. **Group by symptom first.** Read `failures.md` once, whole. Failures that share a module, an
   error shape (the same `Received:` value, the same timeout on a status eShop sets in the
   background) or a page are candidates for one cause. Write the candidate groups down before
   reading any source.
2. **Narrow with what passed.** In `run-results.json`, list the tests in the same area that
   passed. "Every test that waits for something eShop does later, in another service, failed;
   every one that only reads what a request returns passed" points at that other service, not at
   the API or the tests.
3. **Read the logs for services that stopped.** In each `eshop-log-<n>/`, search for state
   changes (`changed state`, `-> Finished`, `Exited`, `FailedToStart`) and exceptions. A service
   that finishes while the others keep running, in every shard, is the strongest environment
   signal there is. Note where each log ends: one that stops shortly after startup says nothing
   about what happened during the tests.
4. **Check history.** A test that passed in every main run in `summary-history.jsonl` and
   `history.jsonl`, and now fails the same way in every shard, is not flaky: something changed.
   A test whose Allure history flips between passed and failed is a flaky candidate.
5. **Read the test, then eShop.** Read the spec and the page object or service it uses, to know
   exactly what it expects. Then find that behaviour in `eshop/`: the `.razor` page, the API
   endpoint, the handler. For a UI failure, read the `error-context` snapshot: it shows what the
   page really rendered.
6. **Rerun what you can.** `pnpm exec playwright test <spec> --grep "<title>"`, headless, with
   `--repeat-each` at most 2, against the local eShop, which runs the commit the run tested:

   | Rerun result | Points at |
   | --- | --- |
   | Fails the same way | The test or eShop: decide which from the source (step 7) |
   | Passes | The CI run's environment, or a flaky test (history decides). Never "fine": it failed in CI |
   | Fails differently | Note both; the local error is often the clearer one |

   An environment fault in CI (a stopped service) usually isn't present locally, so a passing
   rerun plus the CI log is exactly the evidence an environment finding rests on.
7. **Decide the kind.**

   | Signal | Kind |
   | --- | --- |
   | eShop's source does the new thing consistently and deliberately (a moved route, a new required field, reworded text), and nothing in it looks unintended | `test-issue`, `outdated` |
   | eShop's source contradicts itself or the feature's evident intent (two places compute the same value differently, a check the API documents but never runs), or breaks the catalog row the test claims | `eshop-bug` |
   | A service stopped or never started, infrastructure failed, only tests that need that piece failed, and the source shows no defect | `environment` |
   | The test's own logic is wrong and eShop is right: it asserts before the page or a background step has finished, waits on a fixed delay, or uses data a parallel test also changes. History flips between passed and failed, or reruns don't all agree | `test-issue`, `unreliable` |
   | The results vary because eShop itself races: it shows a state before the work behind it is done, and a user would see it too | `eshop-bug` |
   | The results vary because the run's machine was slow or overloaded: many unrelated tests timed out in the same minutes | `environment` |

8. **Time-box the proof of a negative.** Once the environment evidence is in (a service stopped,
   only its tests failed, the rerun passes), don't read the whole service to prove there is no
   bug. Say what evidence would settle it, the service's own output say, and set confidence to
   `medium`.
9. **Write each finding** with the instruction for the writer (below). Every failure in your
   prompt is in exactly one finding.

## What the writer gets

- **`test-issue`, `outdated`**: what eShop does now (file:line), and the exact change: which page
  object `TEXTS` entry, locator or assertion, and the new value. Keep the test's `claims()`.
  Retitle the test only when its title names the old behaviour, and then say the catalog row's
  behaviour text changes too (same row id).
- **`test-issue`, `unreliable`**: what the test does too early or shares (file:line), and what it
  should wait for or own instead: a locator state, a response, a polled outcome, its own data.
  The behaviour it checks doesn't change, so neither do its title, `claims()` or catalog row.
- **`eshop-bug`**: the `bug` fields for `pnpm bugs:add`:
  - `title`: what's wrong, as a user sees it;
  - `priority`: `high` when it shows a customer wrong money or data, or blocks a customer path;
    `medium` when it's wrong but has a workaround; `low` when it's cosmetic;
  - `module`;
  - `expected` and `actual`, with the values from the error;
  - `source`: eShop file:line.

  The instruction also names the step to wrap in `knownBug`: usually the one failing assertion.
- **`environment`**: no writer instruction. In `cause`, say what a person should check or fix,
  and where it shows.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| One finding per failing test | Group by cause: many tests failing on one missing piece are one finding |
| Calling a CI-only failure flaky because the rerun passed | Check the logs and history first: a deterministic failure in every shard isn't flaky |
| Reading a whole service's source to prove it has no bug | Time-box it (step 8) and say what evidence would settle it |
| `high` confidence on an inference | `high` only when the evidence shows the cause directly |
| A writer instruction that says "fix the test" | Name the file, the entry and the new value |
| Telling the writer to change eShop | Never: eShop bugs are logged and wrapped; fixes go through the fork's pull requests |
