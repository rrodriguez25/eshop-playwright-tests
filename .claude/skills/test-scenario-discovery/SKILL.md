---
name: test-scenario-discovery
description: Use when filling, extending or reviewing a module's scenario catalog (test-tooling/scenarios/<module>.scenarios.json), mining eShop's source and running app for the behaviours a module should be tested for, or finding which scenarios a module is missing.
---

# Test scenario discovery

## Overview

Mining turns eShop's source and the running app into catalog rows: one checkable sentence each
about what eShop **should** do, with the evidence behind it. The output is a committed catalog
change and a report; the mining loop (Loop A) opens the pull request from them, and that pull
request is where a person approves the scenarios. Mining writes no tests and logs no
bugs: tests confirm behaviour later, and bugs are logged only when a correct test fails.
Harvest (below) is the same work started from tests that already exist.

The rules for a row (ids, what listing a screen or endpoint promises, kinds, sources) are in
`docs/scenario-catalog.md`. This skill is the procedure; it doesn't repeat them.

## Before you start

- **Work in this repo only.** Read eShop (`C:\GitHub\eShop`, read-only) with absolute paths;
  never `cd` into it. Before creating a worktree, check `git rev-parse --show-toplevel` is this
  repo: a worktree tool uses the current directory's repo, and this one once landed inside
  eShop's.
- **Read `docs/scenario-catalog.md` whole.** Then the module's entry in
  `test-tooling/modules.json`, its existing catalog if there is one (extend it; ids are never
  renamed or reused), and `pnpm scenarios:report <module>`, which lists the inventory items no
  row names yet.
- **A row with `source: "existing-test"` describes a test, not eShop.** It was written from what
  a test already checked, so it can be narrower than the behaviour. A row stating a behaviour
  doesn't settle it until you've checked the row against eShop's source in step 3: when eShop
  does more than the row says, write a new row for the rest (the old row stays as it is). Why:
  `CAT-WRITE-CREATE`, written from tests checking a created item's name and price, kept mining
  from asking whether its other fields are stored.

## Procedure

1. **List the module's surface** from `test-tooling/inventory/screens.json` and
   `endpoints.json`. That is where obligations come from, not the limit of the search.

2. **Follow the data past the module's screens.** A module's behaviour also happens on other
   modules' pages (the bag is filled on the item page), in the layout (the header's bag count),
   and in other services (checkout empties the bag). Trace from each screen and endpoint into:
   the web app's services (`src/WebApp/Services`), the API's handlers and models, scripts in
   `wwwroot/js`, and integration events. Rules live in services more often than in pages.
   Where each kind of file lives: [requirement-evidence.md](requirement-evidence.md), "Finding a
   service's parts". Before writing an effect that crosses into another module (checkout empties
   the bag), read that module's catalog: if a row there already states it, don't repeat it. A
   scenario that spans modules goes in the module that owns its outcome (`docs/scenario-catalog.md`,
   "Which module owns a scenario that crosses services").

3. **Collect requirement evidence for each behaviour,** best source first:
   [requirement-evidence.md](requirement-evidence.md). A row says what that evidence requires,
   not only what the code happens to do.
   - **Stories and tester proposals given as input** are evidence too. A story's criterion is the
     requirement itself: read eShop only to understand an unclear criterion and to find its
     screens and endpoints, and when the code disagrees, write the row as the criterion says and
     mark it a suspected bug (step 5). A tester's scenario is checked against eShop like the rest.
     Match each outcome a criterion states to the row that states it, new or existing:
     one criterion often maps to several rows. Add a row only for an outcome no row states, and add
     the ticket to a matched row's `sourceNote` only when you change that row anyway. `sourceNote`
     wording: `docs/scenario-catalog.md`, "A row".

4. **Write candidates by kind.** For each behaviour, ask in turn:
   - **happy:** the normal path a user or caller takes. For a create or an update, the row
     names each field the caller can set and says each is stored as given; the request model
     in the API's handler lists them. "Creating an item stores it" leaves a dropped field
     untested.
   - **error:** invalid input; no login or the wrong user; an action in the wrong state (a step
     out of order, an order already shipped).
   - **edge:** boundaries (0, 1, the maximum, one past it), empty and full, duplicates, data that
     changed or disappeared since it was used, two users at once.
   - **regression:** a bug that was fixed and could return. Sources:
     `data/bugs.json` entries with `status: "fixed"` (their `fix` links the fork's pull request),
     eShop's commit history if the clone has any, and the upstream `dotnet/eShop` issues and fix commits only with the user's OK
     (fetching from GitHub). When there are none, write none and say so in the report.

5. **Treat a suspected defect as a row, never as a bug.** When the behaviour seems to break its
   requirement, write the row as the **correct** behaviour, and start its `sourceNote` with
   "Suspected eShop bug." followed by the evidence and what was seen. Never run `pnpm bugs:add`
   or edit `data/bugs.json`; the test writer logs it once a test fails.
   - A story's criterion is a requirement on its own. Any other requirement must rest on
     behaviour eShop enforces somewhere: the same check on a sibling call, a validator, a policy,
     a role. A code comment, a name or a status the API
     document lists on every endpoint states intent, not a requirement; when that is all there is,
     leave the row out and list it in the report as a question. Why: a row with no requirement
     behind it turns working code into a logged bug.
   - Check a suspect live only when it's cheap and needs no shared state: read-only states in
     the Playwright MCP browser; anything that changes data through a throwaway spec
     (`tests/ui/zz-mining-probe.spec.ts`) using `test.use({ user: 'new' })` and the API fixtures, which prints what
     it sees, asserts nothing, and is deleted after the run (in a loop run, where `rm` is refused,
     leave it uncommitted: the run moves it out of the branch). Pages that stream can hang rather
     than fail: give the probe a long timeout and sample the page over time.
   - Flows driven by background processes take minutes. Read their timing first (OrderProcessor's
     grace period and poll interval, in requirement-evidence.md), set the probe's timeout past
     it, and sample more often than the fastest step, or intermediate states slip by unseen.
   - When a layer can't be reached (an API that needs a bearer token the suite can't get), don't
     stop: write the row and add "Not checked live: <why>." to `sourceNote`.
   - Record what you saw as "Seen live <YYYY-MM-DD>: <what>." in `sourceNote`.
   - A probe may leave data behind only when a test-owned user owns it (an order placed as
     a new user stays in orderingdb after the user is deleted). Say so in the report.
   - Never change static users (`data/users.json`) or seeded data to reach a state.
   - Never fail a login with a static user, not even once: Identity locks an account after 5
     failures, which breaks every test and person using it for 5 minutes. Wrong passwords,
     lockout and any other refused login are probed with a user the probe creates
     (`user: 'new'` or `testData.users.create()`), or read from the source.

6. **Write the rows.** One checkable sentence each, in business terms as a user or caller would
   say it, with no HTTP method, path, header or code in it (`docs/scenario-catalog.md`, "A row",
   has examples). Split a sentence that needs "and" between unrelated things. Choose screens and
   endpoints by what the row should owe:
   - A screen when the behaviour is seen on that page. Behaviour in the header shows on every
     page: list the module's own screen.
   - An endpoint when the behaviour is that endpoint's contract.
   - **Both, in one row,** when the rule lives in the endpoint and a page shows its result
     unchanged. Find which endpoints the web app's server calls (`src/WebApp/Services`, such as
     `OrderingService.cs`); for each, ask whether its page adds logic of its own. If it doesn't,
     write one row owing both tests, not a UI row and an API row that say the same thing.
   - Separate rows when the page adds its own logic (validation, wording, an empty state) or the
     endpoint does something no page reaches. The web app's own form posts (Blazor's `POST /cart`
     with `_handler`) are the screen, not an API.
   - Another module's screen or endpoint is allowed when the behaviour is this module's and that is
     the only place it can be seen (stock drops in the Catalog API after an order is paid); the
     check warns.
   - A UI action whose result only an API shows (the address entered at checkout) lists the screen
     only; the UI test may read the API to check it.
   - **Refusals:** name the status when the contract documents it ("returns 400"). When eShop's
     sources disagree on it, or the contract documents none, write "is refused" plus what stays
     unchanged ("…, and the order keeps its status"), and put the disagreement in `sourceNote`.
     Every Ordering and Catalog call goes through the suite's `ContractValidator`, which throws on
     an undocumented status; the writer decides how to handle that, not the row.
   - A row that needs a system-wide setting to reach (payment failure needs PaymentProcessor's
     `PaymentSucceeded: false`) is still written; name the setting in `sourceNote`.
   - `sourceNote` names the eShop `file:line` (or eShop's test) the row stands on.
   - `lastUpdated` is today.

7. **Leave out** what no user or caller can observe: decorative elements, framework internals
   (antiforgery fields, form handler names), how something is implemented, and transient states
   no one acts on ("Loading your orders...").

8. **Check:** `pnpm check:scenarios` (0 errors; every warning explained in the report), then
   `pnpm scenarios:report <module>`. Keep the file's formatting as the other catalogs have it
   (2-space indent, `screens` and `endpoints` on one line): edit it as text, since a
   `JSON.stringify` rewrite expands every array and buries the real change in the diff.

9. **Commit and report; never push or open the pull request.** The mining loop (Loop A) opens it
   from your commit, using the report as its description; it is the approval step. The report
   has:
   - rows per kind, with what each kind covers
   - every suspected defect, with its evidence and what was seen
   - gaps: kinds with no source (regression), layers the inventory can't hold (gRPC, for one),
     and the rows behind each warning
   - existing tests that already check a row, for the writer to claim; mining adds no `claims()`

## Harvest: rows from existing tests

Harvest starts from tests that claim no row (`pnpm scenarios:report --unclaimed`) instead of from
the inventory, and is the one kind of mining that adds `claims()`. The loop offers every unclaimed
test, whatever its module. Written from the first harvest run, on identity.

1. **Sort each test offered,** reading what its assertions check, not its title:
   - **The suite's own code** (fixtures, helpers, the contract validator, how users log in,
     cleanup): leave it unclaimed, even when an assertion repeats a row's behaviour. The tests
     written for that behaviour claim the row.
   - **A row in any catalog already states it:** claim that row, whatever its module.
   - **It needs a new row:** write it only in the run's module, following steps 2, 3 and 5 to 7
     (requirement evidence, business terms, the module's own screen for behaviour in the header).
     A test that needs a row in another module stays unclaimed; name the module, so its own
     harvest picks it up.
   - **It asserts nothing eShop requires:** leave it unclaimed and say what it does check.
2. **An assertion made through the suite's own client** (an error the identity client throws)
   checks eShop when only eShop's response decides it: read the client to confirm, and say so in
   the row's `sourceNote`.
3. **A test wrapped in `knownBug`** claims the row for the correct behaviour, never for the bug;
   the row's `sourceNote` names the bug's id. When that row is in another module's catalog and
   its `sourceNote` doesn't name the bug, claim it anyway if the row states what the test checks,
   and report "<row> should name <bug id> in its sourceNote" for that module's next mining run:
   a harvest writes only its own module's catalog. If the test checks something narrower or
   different from the row (a documented error status where the row only says "refused"), leave
   it unclaimed and report the row the other module would need.
4. **A test with a third argument to `claims()`** (`claims('ROW', 'api', DETAILS)`) passes extra
   Playwright test details through, such as an annotation saying the test is waiting on a bug
   fix. It claims its rows the same way; keep the argument as it is.
5. **Add the claims with the Edit tool:** `claims('<ROW-ID>', '<layer>')` after the title, the
   layer from the spec's folder, and `claims` in the import from `fixtures/test`. Change nothing
   else in the spec; the loop refuses any other difference. `sed` through Bash is refused in a
   loop run.
6. **Check:** `pnpm typecheck`, `pnpm check:scenarios` (0 errors) and `pnpm scenarios:report
   <module>`. There's no need to run the specs: `claims()` only adds a tag.
7. **Report** each test offered once: claimed (with its rows) or unclaimed (with why), plus the
   usual report from step 9. A row harvested from a test owes every layer it lists, so a row with
   a screen and an endpoint whose test is an API test leaves a UI test missing; say so.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Rows only from the module's own page | Follow the data into services, other pages, the header and events (step 2) |
| Rows that restate the code ("calls UpdateBasket") | What a user or caller observes, backed by a requirement (steps 3, 6) |
| Only happy paths | Ask every kind for every behaviour (step 4) |
| Taking an `existing-test` row as the whole behaviour | Check it against eShop's source; write a row for what it leaves out (Before you start) |
| "Creating an item stores it" | Name each field the caller can set, and that each is stored as given (step 4) |
| Inventing regression rows | Write them only from a fixed bug or a known fix; otherwise report none |
| Logging a suspected bug | Write the correct behaviour as a row, evidence in `sourceNote` (step 5) |
| Writing the row as the buggy behaviour ("returns 500") | Write what eShop should do; the failing test proves the bug |
| Listing every endpoint a page calls | Only the endpoint whose contract the row is (step 6) |
| A UI row and an API row saying the same thing | One row listing both, when the page shows the endpoint's result unchanged (step 6) |
| A `behaviour` that starts "GET /api/orders returns…" | Business terms: "A user's order list contains only the orders they placed." (step 6) |
| Changing a static user's bag to check something | A throwaway probe with `user: 'new'` (step 5) |
| Adding `claims()` to tests while mining | Report them; claiming is the test writer's job, or a harvest's (see Harvest) |
| Harvest: claiming a row for a test of the suite's own code | Leave it unclaimed; the tests written for the behaviour claim it |
| Pushing the branch or opening the pull request | Commit and report; the mining loop opens it (step 9) |
