# Scenario Catalog

What eShop does, kept as data: one list of behaviours per module. Tests say which behaviours they
check, and a report shows, per module and per test layer, which are covered and which are still
missing. The catalog is what the human approves in `docs/ai-workflow.md`'s flow. Rules for the
tests themselves stay in [`playwright-conventions.md`](playwright-conventions.md).

```powershell
pnpm check:scenarios               # check catalogs, inventory and claims; fails on any error
pnpm scenarios:report              # one line per module and layer
pnpm scenarios:report catalog      # every row, the tests that claim it, what is missing
pnpm scenarios:report catalog --json
pnpm scenarios:report --unclaimed  # tests under tests/ui and tests/api that claim no row (Harvest starts here)
pnpm inventory:generate            # rebuild the screen and endpoint lists from eShop's source
pnpm test:tooling                  # the tooling's own tests
```

## Files

| File | Holds |
| --- | --- |
| `test-tooling/modules.json` | The module list: `id`, `name`, id `prefix`, the eShop pages and endpoint paths each module owns |
| `test-tooling/scenarios/<module>.scenarios.json` | One module's rows. `<module>` is an id in `modules.json` |
| `test-tooling/scenarios/scenario.schema.json` | The shape of a catalog file. Editors check a file against it as you type |
| `test-tooling/scenarios/_template.scenarios.json` | One example row to copy. Files starting with `_` are never read as catalogs |
| `test-tooling/inventory/screens.json`, `endpoints.json` | Every screen and endpoint a row may name. Generated, committed, never edited by hand |
| `test-tooling/inventory/supplement.json` | Kept by hand: the endpoints no page, OpenAPI document or controller in eShop's source declares (Duende's `/connect/*`, the web app's OIDC callbacks), each with the eShop `file:line` that switches it on; widgets with no route (the shopping assistant); and the items eShop as set up never reaches, each with its reason |
| `test-tooling/inventory/services.json` | Kept by hand: every project in eShop's `src/` and how its pages and endpoints reach the inventory, or why none do |
| `test-tooling/scenarios/*.ts` | Loading catalogs, `claims()`, scanning specs, obligations, the check and the report |
| `test-tooling/inventory/inventory.ts` | Discovering screens and endpoints, reading and writing the inventory |
| `test-tooling/*.ts` | Shared by both: types, paths, the module list reader, JSON and printing helpers |
| `*.toolingtest.ts` | The tooling's own tests, beside the code they test (`pnpm test:tooling`). They check the rules on fake input; `check:scenarios` checks the real files. `scripts/` holds the commands |

## A row

```json
{
  "id": "CAT-READ-FILTER-NAME-PREFIX",
  "behaviour": "Listing items filtered by name returns only items whose name starts with it.",
  "screens": [],
  "endpoints": ["GET /api/catalog/items"],
  "kind": "happy",
  "source": "existing-test",
  "sourceNote": "tests/api/catalog.api.spec.ts 'Catalog - Item list filters by name prefix'",
  "status": "active",
  "lastUpdated": "2026-11-26"
}
```

- **A row describes eShop**, never this suite. A test of the suite's own code (the contract
  validator, a service's request building) claims no row.
- **`behaviour`** is one sentence, present tense, that a reader can check without opening a test:
  not "Name filter" but "Listing items filtered by name returns only items whose name starts with
  it." If it needs an "and" between two unrelated things, it is two rows.
- **Write `behaviour` in business terms,** as a user or caller would say it. Never name an HTTP
  method, a path, a header or code; the endpoint goes in `endpoints`, and implementation detail in
  `sourceNote`. Name a status only when it's the outcome a caller relies on, in words plus the
  code:

  | Not | But |
  | --- | --- |
  | GET /api/orders returns only the calling user's orders. | A user's order list contains only the orders they placed. |
  | POST /api/orders with no items returns 400 and creates no order. | An order with no items is refused as invalid (400), and no order is created. |
  | PUT /api/orders/cancel on a 'Paid' order is refused. | A paid order can't be cancelled; it stays 'Paid'. |
- **`kind`**: `happy` (the normal path), `error` (eShop refuses or reports a problem), `edge` (a
  boundary: empty, the maximum, unusual input) or `regression` (a bug that came back once).
- **`source`**: `screen` (read from a page), `business-rule` (a rule in eShop's code),
  `bug`, `new-feature`, or `existing-test` (written from a test that already checks it).
  `sourceNote` is free text for the next reader: an eShop `file:line`, an issue, the test.
- **Stories and tester proposals** feed rows without a `source` of their own: a user story's
  acceptance criteria, or a scenario a tester proposes, may be given to mining as input (pasted, or
  a file the person names; nothing fetches them). `source` stays whatever fits the behaviour;
  `sourceNote` starts with where it came from, then the eShop evidence: `SHOP-101 AC3; src/…` for
  a story's criterion, `Proposed by tester: <expectation>; src/…` for a tester's scenario. One
  criterion may map to several rows, new or existing.
  - **A story's criterion is the requirement.** Developers build from the ticket, so when eShop's
    code does something else, the code is the suspect: the row states what the criterion says and
    its `sourceNote` starts "Suspected eShop bug." with what the code does. eShop's source is read to
    clear up what an unclear criterion means and to find the screens and endpoints, never to
    overrule it. A criterion that stays unclear after that is a question for the story's owner,
    not a row.
  - **A tester's scenario** is checked against eShop like any other evidence; one eShop doesn't
    meet gives a "Suspected eShop bug." row.
- **`critical`** (optional) marks the row a critical flow: an end-to-end path the business can't
  do without. Its value is the business risk in one sentence, what goes wrong for the business
  if the behaviour breaks: "Customers can't buy: a checkout doesn't become a paid order, or stock
  isn't taken off." Mark only a short list, chosen by business impact. There is no separate
  list of flows: the rows are the list, and the reports read it from the catalogs (the summary's
  Critical business paths card, the critical-flows badge and the Coverage Metrics card,
  [`reporting.md`](reporting.md)). A critical row is claimed by at least one `@critical` test,
  and every `@critical` test claims a critical row (`check:scenarios` fails otherwise), so a flow
  can't sit untested and the tag can't drift from the list.
- **`criticalName`** is required on a critical row and allowed on no other: the path's short name
  on the report pages, a few words and at most 40 characters ("Successful purchase", "Concurrent
  last-unit purchase"). The behaviour says what happens; the name is what a reader scans.
- **`lastUpdated`** is the day the row was written, and moves to today whenever `behaviour`,
  `screens`, `endpoints`, `kind` or `status` changes.

### Ids are permanent

`<PREFIX>-<GROUP>-<SLUG>` in capitals. The prefix is the module's, from `modules.json`. Group
words keep catalogs sorted alike: `READ` (what is shown or returned), `WRITE` (creating and
changing), `VAL` (input rules and refusals), `AUTH` (logging in and out), `AUTHZ` (who may do it),
`UI` (pages, layout and wording), `ROUTE` (addresses and links), `FX` (effects that arrive later,
through RabbitMQ, such as an order's status changing).

Tests and history refer to ids, so an id is never renamed or reused:

- To reword a row, edit `behaviour` and set `lastUpdated` to today.
- To split a row, retire it and add new rows with new ids.
- When the behaviour leaves eShop, set `status` to `retired` and keep the row. Tests stop
  claiming it. An open bug only those tests showed is marked obsolete in the same change
  (`pnpm bugs:obsolete`, conventions §9).

### Screens and endpoints decide what a row owes

Spell them exactly as `test-tooling/inventory/` does:

- Screen: `<app>:<route>`, with the route's parameters as page objects write them:
  `webapp:/item/:itemId`, `identity:/account/login`.
- Endpoint: `METHOD /path`, as the OpenAPI document spells it: `GET /api/catalog/items/{id}`.

They are not a list of everything the behaviour touches. Each one is a promise to test on a
layer:

- **List a screen** when the behaviour is seen on that page. The row then owes a UI test.
- **List an endpoint** when the behaviour is that endpoint's contract, something a caller of the
  API observes. The row then owes an API test.
- **List both** when the rule lives in the endpoint and a page shows its result unchanged: the web
  app's server calls the API, and the page adds no logic of its own. "A user's order list contains
  only the orders they placed" is one rule, seen on the orders page and in `GET /api/orders`, so
  it is one row owing both tests.
- **Keep separate rows** when the page adds its own logic (its own validation, wording or empty
  state) or the endpoint does something no page reaches. Checkout's required-field messages and
  the Ordering API's validator are two rules, so two rows.

The browser itself never calls these APIs; the web app's server does. A request the browser
sends to a page (Blazor's form posts, such as `POST /cart`) belongs to that page's screen, not to
an endpoint.

A row may list both, and then owes both. A row naming another module's screen or endpoint is
allowed, with a warning; usually the row belongs to that module.

**Which module owns a scenario that crosses services.** A scenario that spans modules belongs to
the module that owns its outcome: the one whose promise breaks if the scenario fails. When that
isn't clear, the module where the user's action starts wins. The other modules are only set up or
observed. Two orders for the last unit of a product touch Catalog's stock, but the promise that
breaks is Ordering's (one order paid, the other cancelled), so the row is Ordering's. Its test
carries every module's tag, the owner's first (conventions §9).

## Obligations

For each active row:

| Layer | Owed when |
| --- | --- |
| UI | the row names a screen, or a test under `tests/ui` claims it |
| API | the row names an endpoint, or a test under `tests/api` claims it |

Each owed row and layer is in one of three states:

| State | Means |
| --- | --- |
| covered | a test on that layer claims it, and that test runs and isn't a known eShop bug |
| blocked | the only tests claiming it document a known eShop bug: they call `knownBug('<bug id>', …)` (see `data/bugs.json`) |
| missing | no test on that layer claims it, or only skipped ones do |

Missing is normal: rows are written before their tests, and the report is how the gap shows. A
missing obligation never fails a command. A row with no screen, no endpoint and no claim owes
nothing, and the check warns about it.

The check and the report read spec source, not test results. Covered means a test claims the row;
whether that test passes is the test run's answer.

## Claiming rows from a test

```ts
import { claims, expect, test } from '../../fixtures/test';

test('Catalog - Item list filters by name prefix', claims('CAT-READ-FILTER-NAME-PREFIX', 'api'), async ({ catalogApi }) => {
  // ...
});
```

- `claims(ids, layer)` goes in the test's details argument, never in the title. `ids` is one id
  or a list. `layer` is `'ui'` in `tests/ui` and `'api'` in `tests/api`. Specs under `tests/db`
  and `tests/preflight` claim nothing.
- Write the ids and the layer as string literals, directly in the test call: the check reads the
  source, so it cannot follow a variable or a helper.
- Claim a row only when the test's assertions check what the row says. A test asserting only
  that a call fails does not claim a row promising a 404. No tool can check this; a reviewer
  does.
- A test may claim several rows, and several tests may claim one row: a behaviour test and a
  contract test often claim the same one.
- `claims()` adds a tag per row, so `pnpm exec playwright test --grep @CAT-READ-FILTER-NAME-PREFIX`
  runs every test that claims it, and a `scenario` annotation the HTML report shows.
- An optional third argument passes other Playwright test details through, merged with the
  claim's: `claims('ORD-VAL-CANCEL-NOT-FOUND', 'api', AWAITING_REFUSAL_FIX)` adds an annotation
  saying the test waits on a bug fix (`tests/api/ordering.api.spec.ts`). It doesn't change what
  the test claims.

## `pnpm check:scenarios`

Runs without eShop or `.env`, so CI runs it. It prints every problem and exits 1 on any error.

**Fails:**
- A catalog that isn't JSON or doesn't match the schema.
- A JSON file in `scenarios/` that isn't `<module>.scenarios.json` and doesn't start with `_`.
- A file named for no module, a `module` field that differs from the file name, or a `prefix`
  that differs from `modules.json`.
- An id without its module's prefix, or an id used twice.
- A `lastUpdated` that isn't a real date.
- An active row naming a screen or endpoint the inventory doesn't list.
- A claim of an id no catalog defines, or of a retired row.
- A claim with variables instead of literals, a layer other than `ui` or `api`, a layer that
  doesn't match the spec's folder, a claim under `tests/db` or `tests/preflight`, or a `claims()`
  outside a test call's arguments.
- A duplicate module id or prefix, or a missing or malformed inventory file.
- A critical row no `@critical` test claims, a retired row marked critical, a critical row without
  a `criticalName` or a `criticalName` on a row not marked critical, or a `@critical` test that
  claims no critical row.

**Warns:** a row naming another module's screen or endpoint; an active row that owes nothing.

**Never fails:** missing obligations. Each module's counts per layer are printed instead.

## The inventory

`pnpm inventory:generate` reads eShop's source and writes `screens.json` and `endpoints.json`:

- Screens from the `@page` routes under `src/WebApp/Components/Pages`, assigned to modules by
  `screenSources` in `modules.json`.
- Endpoints from the OpenAPI documents in `api/generated/`, assigned by `endpointPrefixes`. One
  endpoint appearing in several API versions is one item, listing its versions.
- Pages and endpoints from the MVC controllers of the projects in `CONTROLLER_PROJECTS`
  (`test-tooling/paths.ts`; today Identity.API), routed the way ASP.NET's default route does,
  `{controller=Home}/{action=Index}`: one endpoint per action and method, and a screen for each
  GET action that renders a view. An action with no `[Http…]` attribute answers any method and is
  listed as GET. They're assigned by `endpointPrefixes`, so a new controller no module claims
  fails generation. Attribute routes aren't supported, and are reported.
- Plus `supplement.json`'s screens and endpoints. A screen with no route of its own, a widget
  the web app shows on every page, is written `webapp:/#<name>` (the shopping assistant is
  `webapp:/#assistant`); a row naming one owes a UI test from any page. A screen's `note` is copied
  into `screens.json` and binds miners and writers: the assistant's says its rows and tests cover
  it with no AI provider configured only.
- Plus `supplement.json`'s `unreachable` marks: an item eShop, as
  set up, never reaches (Identity's consent page, when no client asks for consent) stays in the
  inventory with its reason, and is owed no row. A mark whose item no longer exists fails
  generation, so a mark can't hide something new under an old id.

It needs `ESHOP_SOURCE_DIR` in `.env`, the path of your eShop clone. Run it after
`pnpm generate:api-types`, and whenever eShop's pages change, and commit the result. It fails
when a page or endpoint belongs to no module, or to two: add or fix its module's entry in
`modules.json` and run it again.

It also checks `services.json` against eShop's `src/`. A project the file doesn't list is a
warning: the inventory is still written, so a new service doesn't hold up the rest, and every
Mine run repeats the warning in its pull request until someone lists the project. A listed
project eShop no longer has, or a malformed entry, fails generation. Each project there has a
status: `inventoried` (its pages or endpoints reach the inventory,
and `how` says from where), `no-surface` (a library or background worker), `out-of-scope` (pages
or endpoints this suite doesn't cover, and why), or `module-to-add` (business behaviour the suite
should cover that isn't a module yet). A new eShop service can't go unnoticed: someone decides
which it is.

The report lists, per module, the inventory items no active row names yet. That list is where
scenario discovery starts looking; it is information, not an obligation. Unreachable items are
listed apart, with their reasons.

## Starting a module

1. Check the module is in `test-tooling/modules.json`. A new module gets an `id`, a `name`, a
   `prefix` no other module uses, and the pages and endpoint paths it owns. Then run
   `pnpm inventory:generate`.
2. Copy `_template.scenarios.json` to `<module>.scenarios.json`, and set `module` and `prefix`.
3. Replace the example row with the module's rows, dated today.
4. Run `pnpm check:scenarios`, then `pnpm scenarios:report <module>` to see what is missing.
5. Add `claims()` to the tests that check each row, or write those tests.
