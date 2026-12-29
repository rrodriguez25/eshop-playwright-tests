---
name: test-writer
description: Use when writing UI or API tests for rows of a module's scenario catalog (test-tooling/scenarios/<module>.scenarios.json) or for acceptance criteria or a feature description someone gives, when a module's coverage report shows missing rows, or when a test fails and it isn't clear whether the test or eShop is wrong.
---

# Test writer

## Overview

The writer turns approved catalog rows, or acceptance criteria someone gives, into tests that
prove them. Each test checks one behaviour, names the catalog row it proves with `claims()`, and
would fail if eShop broke that behaviour. Coverage comes from those claims. The writer commits
and reports; the loop's Write mode (`docs/loop-system.md`) runs it with `test-reviewer` until a
batch passes review, then pushes it to the module's pull request, where a person reviews it.

The rules for every test, page object, fixture and helper are in `docs/playwright-conventions.md`;
the rules for rows and claims in `docs/scenario-catalog.md`. This skill is the procedure and
doesn't repeat them.

The writer logs a bug only when a test written against the **correct** behaviour fails and the
row's evidence shows eShop is wrong (step 8). Rows that mining marked "Suspected eShop bug." are
written like any other row.

## Where the cases come from

- **Catalog rows** (the default): each row is a test case, already approved. Go to the procedure.
- **Acceptance criteria, a ticket or a request** ("write tests for checkout validation"): derive
  the cases first, then follow the procedure with each case in place of a row.
  1. For each criterion, find where eShop implements it (the page, service or handler) and what a
     user or caller can observe. That source is the case's evidence, as `sourceNote` is a row's.
  2. Write the cases as a list, one checkable sentence each in business terms: the normal path,
     then errors (invalid input, no login or the wrong user, the wrong state), then edges
     (boundaries and one past them, empty and full, duplicates, data changed or gone, two users).
     A case that names a class ("an address field") gets one test on one member, unless the
     source handles the members differently. A case the suite can't reach yet (a layer it has no
     access to) stays on the list, marked blocked with the reason.
     When the request asks to see the cases first, stop here and report them.
  3. Match each case against every module's catalog (`test-tooling/scenarios/*.scenarios.json`),
     not only the one the criteria are about. A case a row already states is that row: claim it.
     When the criterion asks for more than the row says, assert both and claim the row, and
     report the row's wording as one to extend. A case no row states gets a test with no
     `claims()`, and goes in the report as a candidate row. Rows next to the criteria that they
     don't ask for are listed as related, not written. Never edit a catalog: rows are mined and
     approved separately.
  4. The criteria are the requirement. When a correct test fails because eShop differs from them,
     that is the evidence for step 8; cite the criterion in `--expected`.

## Before you start

- Work in this repo only; read eShop (`C:\GitHub\eShop`, read-only) with absolute paths. Check
  `git rev-parse --show-toplevel` before creating a worktree.
- `pnpm scenarios:report <module>` lists the rows still missing a test. Write only the rows you
  were given; others you notice go in the report.

## Procedure

1. **Batch the rows by the data they need,** not by their id group: rows that need one user and
   one product together, rows about quantities together, rows that need two users, a logged-out
   visitor, changed catalog data or a placed order together. Commit each batch once it passes;
   the page objects and fixtures it adds go in with the first batch that uses them.

2. **For each row, find what proves it.** Read its `behaviour` and `sourceNote`, then open the
   eShop `file:line` it names. Decide which value on the screen or in the response shows the
   behaviour, and **trace where that value comes from:** read back from eShop's storage, or echoed
   from what the test just sent (a form's posted value, a client-side script's normalising). An
   echoed value proves nothing about what eShop stored: assert a value it reads back (a summary
   recalculated from the stored data, the page after a reload, a later GET).

3. **Plan the tests.** One behaviour per test, so:
   - A row that lists several fields or values (five required fields, inputs 0, -3 and `e`) gets
     one test per field or value, each claiming the same row.
   - A row with a boundary gets a test on each side when a wrong comparison would still pass one
     (99 shows "99", 100 shows "99+").
   - An existing test that checks two rows is split before claiming.
   - Each test is arrange, act, assert, once. A test with two act-and-assert rounds is two tests.

4. **Plan the data, then reach for `test-data-seeder`.** Decide who is logged in (`user: 'new'`
   when the test changes a user's bag, orders or profile; a static user for reads; tests that need
   no login in a `describe` of their own) and what data the test owns. Set up through the fastest
   reliable layer the suite has; use the UI only for the step the test checks. Setup may use
   another row's behaviour when this test doesn't assert it. Choose values that make the outcome
   unambiguous: prices whose totals can't coincide, an id or name only this test's data has.
   When the asserted value comes from a fixture that gives every test the same default (every
   new user's address), extend the fixture to take the value from the test.
   When a fixture or helper is missing, build it with `test-data-seeder`.

5. **Map only what the tests touch.** When a page object lacks a locator or a screen, add exactly
   the locators and actions these tests use, with `mapping-page-objects`. Leave the rest of the
   page unmapped, however easy it would be to add. Remove an `// Unverified:` marker once a test
   has confirmed that locator.

6. **Write the tests.** Arrange through fixtures and helpers; in the arrange section, wait for
   state with page-object actions rather than assertions. The one exception is a check that pins
   the baseline the final assertion compares against (the bag's total before placing the order):
   keep it, with a comment saying it's a precondition. Act once. Assert the outcome from
   step 2, not an intermediate state. `claims()` names only rows whose behaviour the assertions
   check.

7. **Run.** `pnpm exec playwright test <spec> --repeat-each=2` headless, for every spec you added
   or changed, and nothing more: never `pnpm test` or a whole project, even
   when a shared fixture, helper or page object changed. CI's Scoped tests workflow runs on the
   pull request, with every spec the change affects (the whole suite when shared code changed).
   Don't pass
   `--reporter` when you need the known-bugs summary or `test-results/known-bugs.json`: it
   replaces the configured reporters.

8. **When a test fails, decide who is wrong.** Check the test first: the locator, the wait, the
   data. Then read the row's evidence in eShop's source, and check the requirement itself exists:
   eShop enforces it somewhere (see `test-scenario-discovery`, step 5), not only a comment or a
   generic status says so. A row without one is reported for retiring, not logged as a bug. Only
   when the test is right and eShop isn't:
   - `pnpm bugs:add --title "…" --priority <…> --module <module> --found writing --expected "…"
     --actual "…" --source "<file:line>"`; it prints the id. A bug logged from a Loop B triage
     finding uses `--found triage` instead (the command the triage gives has it).
   - Wrap only the steps where the bug shows in `knownBug('<id>', …)`, with a one-line comment
     naming the bug, last in the test. Include the navigation when the bug can surface while the
     page loads (a hang, an empty 4xx).
   - Ask what a **partial fix** would make the wrapper report. If eShop fixed half of it (the page
     renders its heading, the body still fails), the wrapper must still fail: assert the part
     that proves the row, not the first thing that renders.
   - Run the new `knownBug` test headless and `--headed` once.
   A row that isn't eShop's fault but can't be tested (a layer the suite can't reach) is left
   unclaimed and reported.

9. **Check coverage.** `pnpm typecheck`, `pnpm check:scenarios` (0 errors), `pnpm check:tags`
   (0 errors: each describe carries its area tag, the claimed rows' module first when a test
   crosses modules, conventions §9) and
   `pnpm scenarios:report <module>`: each row given is covered or blocked by a known bug.

10. **Stay in scope.** Change what these rows need: their spec, and the page objects, fixtures and
    helpers they use. A refactor elsewhere, even a good one (reusing a new action in another
    spec), and doc updates beyond what the conventions require go in the report, not the diff.

11. **Commit and report; never push or open a pull request.** The loop script does that once
    `test-reviewer` passes the batch; review findings come back to you to fix. The report
    has: rows or cases per batch and the tests for them; for acceptance criteria, the cases
    derived and the candidate rows no catalog row states; bugs logged, with their expected, actual and source (what was given to `bugs:add`); rows
    left unclaimed and why; what was mapped or added and for which test; data the tests leave
    behind; and the checks run with their counts.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Asserting the value the page echoes after a form post | Trace the value to eShop's storage; assert a value read back (step 2) |
| One test for a row listing five fields | One test per field, each claiming the row (step 3) |
| Asserting in the middle of arrange, or two act-and-assert rounds | One act, one assert section; split the test (steps 3, 6) |
| Filling the whole page object because it was open anyway | Map only the locators the tests touch (step 5) |
| Setting up through the UI because the test is a UI test | The fastest reliable layer; UI only for the step under test (step 4) |
| Telling users' data apart by a coincidence (a price) when an id exists | Choose data only this test has, or read the id the system gives it (step 4) |
| A `knownBug` wrapper around the first thing that renders | Wrap the part that proves the row; ask what a partial fix reports (step 8) |
| Logging a bug when the test is wrong | Check the test first, then the row's evidence (step 8) |
| Refactoring another spec to reuse the new action | Report it; change only what the rows need (step 10) |
| Running with `--reporter=line` and expecting the known-bugs summary | Run without `--reporter` (step 7) |
| Only the happy path of an acceptance criterion | Derive error and edge cases too ("Where the cases come from") |
| Adding rows to a catalog for cases from acceptance criteria | Claim the rows that exist; report the rest as candidate rows |
| Pushing the branch or opening the pull request | Commit and report; the loop script pushes after review (step 11) |
