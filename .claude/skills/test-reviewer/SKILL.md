---
name: test-reviewer
description: Use when reviewing a change to this suite's tests, page objects, fixtures or helpers before it is pushed or merged, when checking that tests prove the catalog rows or acceptance criteria they claim, or when a batch from test-writer needs a pass or changes-needed verdict.
---

# Test reviewer

## Overview

The reviewer decides whether a change is ready for a person to review: each test proves what it
claims, follows the conventions, and is stable in parallel. It starts with a fresh context and
never sees how the change was written, so its read isn't anchored on the writer's. It reads and
runs; it never edits, commits, pushes or comments. The loop's Write mode (`docs/loop-system.md`)
sends its findings back to `test-writer` until the verdict is pass.

The rules it checks against are in `docs/playwright-conventions.md` and
`docs/scenario-catalog.md`. This skill is the procedure and doesn't repeat them.

**Which rules:** the conventions and skills the change will be merged with: the base branch's,
plus any the change itself edits. When a finding comes from the writer following an older rule
the base has since changed, say so in the finding; it is still a finding.

## Procedure

1. **Get the change.** Git commands work from any worktree of this repo, so name the branch
   rather than changing directory: `git log --oneline <base>..<branch>`,
   `git diff --stat <base>...<branch>`, then the full diff (write it to a file in the scratchpad
   when it's long and read it in parts). Run `pnpm` from the change's own checkout, which has its
   `.env` and dependencies. Read the writer's report if you were given one, for what it claims,
   not for its reasoning.

2. **List what each test claims.** One line per test: its name, the rows in its `claims()` (or the
   acceptance criterion it was written for), each row's `behaviour`, and its `sourceNote`. Rows
   come from `test-tooling/scenarios/*.scenarios.json`. This table is the spine of the review.
   A change to fixtures or helpers comes with a check spec that claims no rows; its spine is the
   fixture's contract instead (`test-data-seeder`): what is created, how it is found, that it is
   isolated between parallel tests, what is cleaned up or left behind. Label those tests
   "none (fixture contract)" in the table.
   A rename or refactor meant to change no behaviour has its own spine: diff the test bodies
   with the names normalised (only names may differ), and grep the whole repo for every old
   name, including docs, skills, comments and the catalogs. A row's `sourceNote` often quotes a
   test's file and title, so renaming a spec or retitling a test changes the catalog too.

3. **For each test, check it proves its row.**
   - Open the eShop `file:line` the row rests on (`C:\GitHub\eShop`, read-only).
   - For **each assertion, trace the asserted value to its source** in eShop: read back from
     storage, or echoed from what the test just sent (a form's posted value, Blazor's pending
     value, a client-side script's normalising). An echoed value doesn't prove a stored change.
   - Ask: if eShop broke this behaviour, would the test fail? If a weaker or adjacent
     behaviour would also pass it, the test only partly proves the row.
   - Check it claims nothing its assertions don't check, and that a row listing several fields,
     values or a boundary has a test for each.
   - Check how it tells its data apart: by an id or name only it has, not by a coincidence.

4. **For each `knownBug` wrapper,** read the bug in `data/bugs.json` and the eShop source it
   cites: is eShop wrong, not the test? Then ask what a **partial fix** would make the wrapper
   report: if the part that proves the row could still be broken while the wrapper reports the bug
   fixed, it wraps too little. Check it's last in the test and holds the navigation when the bug
   can surface while loading. Read `test-results/**/error-context.md` after a run to see which
   step it fails at.

5. **Check the conventions** on every changed file, section by section: layers and imports,
   locators, waiting, page-object layout and `TEXTS`, steps, spec structure, helpers' folders,
   fixtures, database rules, test data and isolation, naming.
   - A new member of `testData`: does its setup create anything, depend on `page` or `context`,
     or open something per test? Every test that asks for `testData` pays for it.
   - Spec structure: arrange, act, assert once. A check in arrange that pins the baseline the
     final assertion compares against (the bag's total before placing the order) is a
     precondition: fine with a comment saying so. Any other assertion in arrange, or a second
     act-and-assert round, is a finding.
   - Comments that state how eShop behaves are checked against eShop's source when a test relies
     on them; a claim about an element no test uses goes with the scope finding (step 6).

6. **Check the scope.** Every change should serve the claimed rows or criteria: page objects
   mapped beyond what the tests use, refactors of other specs, and doc edits the conventions don't
   require are findings, however good they are. Doc edits a change forces (a renamed fixture's
   mentions) are in scope. A new or changed rule is a finding unless the brief asked for it; then
   check the change presents it as a rule change for the person to approve, and list it in the
   report so it isn't missed.

7. **Check data and isolation.** Each test owns the data it changes and cleans it up; teardown
   deletes everything even when one delete fails; nothing depends on another test's data or on
   seeded data's position; what's left behind is what the conventions accept. For setup that
   calls eShop, read the handlers behind it: does the fixture's comment state what the call sets
   off (events, background steps), and is what teardown deletes safe for what eShop still does
   with it afterwards?

8. **Run it.** `pnpm typecheck`, `pnpm check:scenarios`, `pnpm check:tags` (each describe's
   first area tag is the module of the rows its tests claim, and a test that crosses modules
   tags each one it touches, conventions §9), and each spec the change added or changed with
   `--repeat-each=2` headless. That is all: never `pnpm test`
   or a whole project, even when a shared fixture, helper or page object changed. CI's Scoped tests
   workflow runs on the pull request, with every spec the change affects (the whole suite when
   shared code changed), and passes before it merges.
   Don't pass `--reporter`: it hides the known-bugs summary. A test that fails or flakes is a
   blocker; report the step and the error. Failures the summary lists as known bugs still
   present are expected. A failure outside the changed specs is the change's only if it doesn't
   also fail on the base branch; otherwise report it as pre-existing, not as a finding.

9. **Report a verdict.**
   - **Findings,** most severe first:
     - **blocker:** a failing or flaky test, or a test that doesn't prove what it claims;
     - **should-fix:** a test that only partly proves its row, a broken convention (structure,
       layers, isolation, scope), or a cleanup gap;
     - **nit:** wording, naming, comments, and small out-of-scope changes that alter no behaviour.

     Each has
     `file:line`, what's wrong, the concrete failure scenario, and a fix. Report only what you
     verified; mark anything uncertain as uncertain.
   - **A table per test:** name, claimed row, proves it (yes / partly / no), one-line reason.
   - **Verdict:** `pass` when there are no blockers or should-fix findings, otherwise
     `changes needed`. Nits don't block.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Trusting an assertion because it names the right element | Trace the value to eShop's storage (step 3) |
| Accepting a `knownBug` wrapper that holds the first thing to render | Ask what a partial fix would report (step 4) |
| Reviewing only the spec | Every changed file, including page objects, fixtures and docs (steps 5, 6) |
| Treating extra mapping or a refactor elsewhere as a bonus | A scope finding (step 6) |
| Approving without running the tests | Run them, repeated (step 8) |
| Fixing what you found | Report it; the writer fixes |
| A verdict of pass with should-fix findings open | `changes needed` until only nits remain (step 9) |
