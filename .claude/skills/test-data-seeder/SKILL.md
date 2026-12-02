---
name: test-data-seeder
description: Use when a test needs data or state the suite can't create yet (a user with a placed order, items in a bag, a changed setting), when adding or changing a fixture or helper in fixtures/, helpers/setup, helpers/api or helpers/db, or when test data leaks, collides between parallel tests, or can't be cleaned up.
---

# Test data seeder

## Overview

The seeder gives tests the state they start from: created for the test, named so failures are
readable, safe when every test runs in parallel against one eShop, and cleaned up after. It
builds fixtures and helpers; it writes no scenario tests and claims no rows.

The rules are in `docs/playwright-conventions.md`: layers (§1), Helpers, Database (§7), Test data
and isolation (§8), fixtures and naming (§10). This skill is the procedure and doesn't repeat them.

## Procedure

1. **Check what exists.** Read `fixtures/test.ts` (fixtures grouped by type: `PageFixtures`,
   `UserFixtures`, `DataFixtures`, …), `helpers/setup`, `helpers/api`, `helpers/db` and the API
   services in `api/`. Extend what's there before adding: a second item is `testData.catalogItems.create()`,
   a second user is `testData.users.create()`.

2. **Choose the layer, fastest reliable first:**
   1. **eShop's API**, through its service in `api/` (every response is contract-checked).
   2. **The database,** only for state no API can create, and only rows the test owns (§7). It
      skips eShop's events, so other services never react.
   3. **The browser,** only when neither reaches it (the bag while the Basket API is gRPC), as a
      `helpers/ui` setup helper built from page-object actions.
   Never copy a secret out of eShop's configuration to get access. A public client or a flow
   eShop already exposes is fine; name it and the eShop `file:line` it depends on.

3. **Know what the setup sets off.** Read the eShop handler behind each call before relying on
   it: what else changes (placing an order empties the bag, through an integration event), and
   what moves on its own later (orders leave "Submitted" after the grace period). Say it in the
   fixture's doc comment. A test that needs the state before a background step must assert
   before it can run, or poll for the state it needs (`expect.poll`), never assume it.

4. **Identify what was created.** Use the id the API returns. When it returns none, find the new
   record by something only this test's data has, scoped to the test's own user or prefix (list
   before and after, by owner), and throw unless exactly one appeared. Never take "the latest"
   from a shared list.

5. **Plan the cleanup.** Delete through the API by the ids created, in the fixture's teardown,
   every one even when one fails (collect the errors, then throw). Delete by id, never by a name
   pattern: parallel workers would delete each other's data and overlap locks. When eShop can't
   delete something (orders), it must belong to a user the test owns and deletes, so nothing
   reaches another test; the member then has no teardown of its own, still joins `testData`,
   and its comment says what stays behind and why. Data a test deletes early goes through
   the fixture (`testData.catalogItems.delete(item)`), so teardown skips it.

6. **Make it parallel-safe.** Unique names with `uniqueName('<descriptive-prefix>')`, realistic
   values, and values whose sums and totals can't coincide between items. Read-only use of seeded
   data. For database writes: short transactions with SQL only, rows written in id order when a
   transaction writes several, never rows eShop's background processes also write (§7). When
   sharing really can't be avoided, it's a case for serial mode (§8), not for explicit locks.

7. **Shape the API.** Put each piece where the Helpers rules send it: one API call in its service;
   a multi-call API flow in `helpers/api/`; work spanning layers (API and database, or creating a
   user and logging them in) in `helpers/setup/`; SQL in `helpers/db/`. A fixture when it needs
   setup and teardown, or state per test or per worker; a plain function otherwise. Test data
   the test owns is a new member of `testData` (§10): an internal `_<name>` fixture that hands
   the test a factory (`create(overrides?)`, plus `delete(x)` when tests remove one early) and
   creates nothing until it's called, never depends on the browser, and gets anything expensive
   from a worker-scoped fixture. It works for every user the suite can log in that it applies to,
   or throws saying which it doesn't support.

8. **Prove it with a minimal spec,** or with the test that needed it. The proving test checks the
   fixture's contract: what was created, that cleanup ran, that two parallel tests don't see each
   other's data (`--repeat-each=3`, and `--workers` above 1). It claims no catalog row: claiming
   is the test writer's, with assertions that prove the row. It lives in the layer it exercises,
   named after the fixture, `tests/<layer>/test-<data>.<layer>.spec.ts` (as
   `tests/db/test-users.db.spec.ts`), so feature specs keep their names.

9. **Stay in scope and report.** When a convention doesn't cover the new data (a new kind of
   leftover, a new external dependency), propose the rule in the report rather than editing the
   conventions in passing. When the brief asks for the rule, write it, and list it in the report
   as a rule change for the person to approve. Doc edits your change forces (a renamed fixture)
   are part of the change. Report: the fixture's API with a snippet; how data is created,
   identified and cleaned up, and what's left behind; side effects and timing; eShop dependencies
   with `file:line`; the checks run.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Inserting rows the API could create | API first; the database only for what no API makes (step 2) |
| Copying a client secret or password from eShop's config | Use a flow eShop exposes publicly, or report the gap (step 2) |
| Ignoring what the setup triggers (bag emptied, status moving on) | Read the handler; document and assert before it, or poll (step 3) |
| Taking the newest record from a shared list | The returned id, or before/after scoped to the test's owner; exactly one (step 4) |
| Cleaning up with `delete … where name like 'test-%'` | Delete by the ids created (step 5) |
| A teardown loop that stops at the first failed delete | Delete every one, then throw all failures (step 5) |
| A fixture that silently only works for one kind of user | Support each user it applies to, or throw naming the unsupported one (step 7) |
| Claiming catalog rows in the proving spec | Prove the fixture's contract; leave claims to the test writer (step 8) |
| Adding a convention rule in passing | Propose it in the report (step 9) |
