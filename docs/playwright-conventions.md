# Playwright Conventions

How tests are written in this repository, for people and AI agents alike. `CLAUDE.md` imports
this file, and project skills point here instead of repeating it. A reason is given only where a
rule is specific to this project or departs from common practice.

When a rule and a real need conflict, raise it or change the rule here first. Don't leave a silent
exception in a spec.

---

## 1. Layers

```
tests/  ──►  helpers/  ──►  pages/   api/   auth/   db/  ──►  eShop (browser, HTTP, PostgreSQL)
  │                           ▲
  └──── fixtures/test.ts ─────┘   (hands page objects, API services, logged-in sessions and the db client to tests)
```

| Layer | Contains | May use |
| --- | --- | --- |
| `tests/ui`, `tests/api`, `tests/db` | Specs: what is tested and what is expected. | Fixtures, helpers, page objects, API services |
| `tests/preflight` | Checks that must pass before the suite runs (see [Before the suite](#before-the-suite)). | Same as specs |
| `helpers/` | Reusable steps and utilities, by type (see [Helpers](#helpers)). | Page objects, API services, `db/`, `data/`, other helpers; `helpers/setup/` also `config/env.ts` |
| `pages/` | Page objects: locators, actions and verifications for one page. Components shared by pages in `pages/components/`. | `@playwright/test`, other page objects and components |
| `api/` | One typed service class per eShop API, plus generated types. | `APIRequestContext` only |
| `auth/` | Logging users in to eShop's Identity, getting their API access tokens and holding their sessions. No user data, no SQL. | `@playwright/test` and Node built-ins only |
| `db/` | Connections, queries, transactions. No eShop table knowledge. | `pg` only |
| `data/` | Static test data as JSON, such as `users.json`, and `bugs.json`: every known eShop bug, open or fixed, kept here so it's easy to find. No secrets. | Nothing |
| `fixtures/test.ts` | The `test`, `expect`, `claims` and `knownBug` every spec imports. Only what needs setup, teardown or per-test or per-worker state is a fixture; a plain lookup is a helper function. | Everything above |
| `config/env.ts` | Every environment variable the suite reads. | `process.env` |
| `test-tooling/` | The scenario catalog (`scenarios/`, `inventory/`: modules, inventories, catalogs, `claims()`, the code behind `check:scenarios` and `scenarios:report`; see [`scenario-catalog.md`](scenario-catalog.md)) and the code for known eShop bugs (`bugs/`: `knownBug()`, the known-bugs reporter, the code behind `bugs:add` and `bugs:sync`; the list itself is `data/bugs.json`), the tag registry (`tags/`: `tags.json` and the code behind `check:tags`), and the run report (`report/`: the run-results reporter, the gate, coverage, history and the pages behind `report:site`; see [`reporting.md`](reporting.md)). Never imported by page objects, services or helpers. | `config/paths.ts`, `data/bugs.json`, Node built-ins, `typescript`, `ajv`, `@playwright/test` |

- Specs contain no raw selectors, URLs, SQL or `process.env`.
- Only `helpers/db` contains SQL or eShop table and column names. Why: they are eShop's internal
  schema and change with its migrations; one folder keeps that change in one place. This applies
  anywhere the schema could leak, not only to SQL strings.
- Lower layers never import higher ones.
- `auth/` knows how a user logs in, never where the user came from: it takes URLs and credentials
  as arguments and reads no environment variables. Static users come from `data/users.json`;
  users a test creates come from `helpers/setup/`. Specs never import `auth/`; they log in through
  `test.use({ user: '<key>' | 'new' })` or `testData.users`.

### Before the suite

- `tests/preflight` holds checks that must pass before any UI or API test runs: every static user
  logs in, and every eShop database answers. It runs in the `preflight` project, which `chromium`
  and `api` depend on, with no retries. Playwright runs a dependency in full even when a run is
  filtered by tag or by changed files, so scoped runs are gated too.
  Why: a check that retries a wrong password counts toward Identity's lockout.
- A preflight check verifies a precondition and fails with what to fix. It never changes eShop.

### Helpers

Where a new helper goes, first match wins:

1. **Prepares or cleans up test state across layers** (creates data through the API and checks it
   in the database, logs a user in and fills a basket), usually called from a fixture →
   `helpers/setup/`. Test data utilities such as `uniqueName` also go here.
2. **Touches the database** → `helpers/db/`.
3. **Calls an eShop API, no database** → `helpers/api/`.
4. **Works with the browser**: page objects, locators, DOM checks, or matching the requests and
   responses a page makes → `helpers/ui/`.
5. **General utility with no eShop ties** (retrying, polling, formatting) → `helpers/` root.

| Folder | Belongs here | Does not belong here |
| --- | --- | --- |
| `helpers/setup/` | Multi-layer arrange and cleanup, test data utilities | A single read with no setup purpose |
| `helpers/db/` | Queries and writes on eShop's databases | API calls, browser steps |
| `helpers/api/` | Multi-call API flows, typed builders of API payloads | SQL, browser steps |
| `helpers/ui/` | Flows spanning several page objects, browser-only setup that opens a page and uses its actions, request and response matchers | SQL, API calls |
| `helpers/` root | Utilities usable in any project: `function-helper.ts` (general functions), `retry-helper.ts` (retrying and polling) | Anything that knows about eShop |

- Keep database and API work separate. If a helper would do both, write one in `helpers/db/` and
  one in `helpers/api/` when each is useful alone. Only an indivisible operation combines them,
  and that is setup, so it goes in `helpers/setup/`.
- A single page's actions belong in its page object, not in `helpers/ui/`, and a page object
  method never opens its own page. `helpers/ui/` is for flows that span pages, and for setup that
  opens a page and uses its actions (`addItemToBag()`: open the item page, then
  `ItemPage.addToBag()`). A test whose behaviour is that action calls the page object directly,
  so the step under test stays visible.
- Extract logic into a shared function once it appears in three or more places (specs, helpers
  or page objects). Two copies stay inline. Why: extracting earlier guesses at an abstraction
  before the cases show what it should be.
- Before writing a utility, check `function-helper.ts` and `retry-helper.ts`; add to them rather
  than creating another general-purpose file.
- Name files by feature (`helpers/db/catalog.ts`); the folder already says the type, so no
  `-db-helper` suffix. The two root files are the exception, named for what they hold.
- Folders stay flat. Add a feature subfolder (`helpers/ui/checkout/`) only when one feature has
  several helpers in the same folder.

## 2. Imports

- Specs import `test`, `expect`, `claims` and `knownBug` from `fixtures/test`, never from
  `@playwright/test` or `test-tooling/`. Why: the custom fixtures (`homePage`, `catalogApi`, `orderingApi`, `db`) exist only on the extended `test`;
  the base import compiles but fails at runtime.
- Use `import type` for type-only imports.

## 3. Locators

Use the first option that works:

1. `getByRole(role, { name })`
2. `getByLabel`, `getByPlaceholder`, `getByText`
3. `getByTestId`
4. CSS, scoped tightly, with a comment saying why nothing above works

- `getByTestId` is rarely available. Why: eShop's markup has few test IDs, and the fork changes
  eShop only to fix logged bugs, never to suit the tests, so don't plan on adding them.
- No XPath and no layout-based selectors (`div > div:nth-child(3)`).
- Use `exact: true` when one name is a prefix of another (`'Orders'` vs `'Orders history'`).
- Narrow with `filter({ hasText })` or a parent locator rather than `.first()` or `.nth()`.
- Locators live in page objects.
- Map page objects from eShop's source and the live page, never from memory or guesses. The
  page's `.razor` source says what exists, including elements that only render for some users,
  data or states; the live page (Playwright MCP snapshot, or `pnpm exec playwright codegen
  https://localhost:7298`) says how to locate it. Why: a live snapshot shows one state at a time,
  so mapping from it alone misses whole parts of a page.
- An element mapped from the source but not yet seen live gets a comment starting
  `// Unverified:` with the file and the condition it renders under. Remove it once a test has
  confirmed the locator on the live page. Full procedure: `docs/ai-workflow.md`.

## 4. Assertions and waiting

- Web-first assertions only: `await expect(locator).toBeVisible()`, never
  `expect(await locator.isVisible()).toBe(true)`.
- No `page.waitForTimeout`, fixed sleeps or `waitForLoadState('networkidle')`. Rely on
  auto-waiting, or wait for a locator state, URL, response or value.
- eShop finishes some work in the background: orders move between services through RabbitMQ, so
  their database rows and statuses appear after the request returns. Poll for those outcomes with
  `expect.poll` or `expect(...).toPass()` and an explicit timeout.
- One exception to the no-fixed-wait rule: an outcome that must *not* happen is watched for a
  stated window with `expectToStay()` (`helpers/retry-helper.ts`), and a comment says where the
  window's length comes from. Never use it to wait for something to happen. Why: a check made at
  once passes before the effect could appear, so it proves nothing.
- Assert the outcome a user or caller observes, not intermediate steps.
- Add a message to an assertion when the failure wouldn't be obvious.
- Checks reused across specs live in page objects as `verify<Something>()` methods; the spec
  decides which checks a test makes.

## 5. Page objects

- One class per page: `pages/<name>-page.ts`, extending `BasePage`. Parts of a page are mapped in
  its page object unless they qualify as a component (see [Components](#components)).
- Every page object defines `URL_PATH`, the screen's path relative to the base URL. A page with
  route parameters writes them as a template and declares their types on `BasePage`:
  `class ItemPage extends BasePage<{ itemId: number }>` with `URL_PATH = '/item/:itemId'`.
  `goto()` then requires the parameters (`itemPage.goto({ itemId })`), and `verifyPageIsOpen()`
  takes them optionally: with them it checks the exact path, without them any value. Why: the
  page object stays one instance per screen, so it can be a fixture, and no call depends on state
  an earlier call left behind.
- Every page object defines `readyIndicator`: an element only that page shows once it has
  rendered, usually its main heading.
- Every page object has `goto()` and `verifyPageIsOpen()`, inherited from `BasePage`.
  `verifyPageIsOpen()` asserts the URL path against `URL_PATH` and that `readyIndicator` is
  visible. Call it after navigating, including after an action that lands on another page.
- Text the screen shows (headings, labels, button names, messages) goes in a `static readonly
  TEXTS` object on the page object, `as const`. Locators and verifications use it, and specs may
  read it (`HomePage.TEXTS.heading`). No screen text is repeated as a string literal elsewhere.
- Class layout, top to bottom: `TEXTS`, `URL_PATH`, `readyIndicator`, other locators declared
  `readonly`, constructor that assigns the locators, then methods.
- Methods are for multi-step actions and for verifications. No method that wraps a single action:
  specs use the locator directly (`await productPage.addToBagButton.click()`).
- Actions are named after what a user does (`placeOrder()`, `addToBag()`, `checkout()`), verifications start with `verify`.
- Wrap each method's body in `test.step()` named after the user's intent. Include the arguments in
  the step name when there are fewer than three, so the report shows what was used.
- An action that navigates to another page returns that page's object.
- Register each page object as a fixture with `pageFixture(<Name>Page)` from `fixtures/factory.ts`;
  specs receive it, never construct it. Constructors take only `page`; route parameters go to
  `goto()` and `verifyPageIsOpen()`. Inside page objects, an action that lands on another page
  constructs that page's object with `new`.

### Components

- A part of a page gets its own class only when it appears on two or more pages (the header bar)
  or is a self-contained widget with its own open and closed state (a dialog, a drawer).
  Otherwise its locators stay in the page object, even when the part looks separate (the
  catalog's filters panel). Why: a class per visual part adds objects for tests to juggle before
  any reuse pays for them.
- Components are plain classes in `pages/components/<name>.ts`, built from `page` and scoped to a
  root locator. They don't extend `BasePage` and have no `URL_PATH`, `readyIndicator` or fixture.
  The other page object rules (`TEXTS`, layout, methods, steps) apply.
- A page exposes the components it contains as `readonly` properties (`cartPage.couponDialog`). A
  component every screen of the web app shows is a property of `BasePage` (`homePage.header`).
- Components import no page objects. Why: `BasePage` imports the header, so a component importing
  a page creates a circular import. An action that lands on a page lives in the page object that
  calls it, or in `helpers/ui/`.

```ts
export class CheckoutPage extends BasePage {
  static readonly TEXTS = {
    heading: 'Checkout',
    address: 'Address',
    city: 'City',
    placeOrder: 'Place order',
  } as const;

  readonly URL_PATH = '/checkout';
  protected readonly readyIndicator: Locator;
  readonly addressInput: Locator;
  readonly cityInput: Locator;
  readonly placeOrderButton: Locator;

  constructor(page: Page) {
    super(page);
    this.readyIndicator = page.getByRole('heading', { name: CheckoutPage.TEXTS.heading });
    this.addressInput = page.getByLabel(CheckoutPage.TEXTS.address);
    this.cityInput = page.getByLabel(CheckoutPage.TEXTS.city);
    this.placeOrderButton = page.getByRole('button', { name: CheckoutPage.TEXTS.placeOrder });
  }

  async placeOrder(address: string, city: string): Promise<OrdersPage> {
    return test.step(`Place order shipping to ${address}, ${city}`, async () => {
      await this.addressInput.fill(address);
      await this.cityInput.fill(city);
      await this.placeOrderButton.click();
      const ordersPage = new OrdersPage(this.page);
      await ordersPage.verifyPageIsOpen();
      return ordersPage;
    });
  }

  async verifyShippingAddress(address: string, city: string): Promise<void> {
    await test.step(`Verify shipping address is ${address}, ${city}`, async () => {
      await expect(this.addressInput).toHaveValue(address);
      await expect(this.cityInput).toHaveValue(city);
    });
  }
}
```

## 6. API services

- One service class per eShop API: `api/<name>-api-service.ts`, built on `APIRequestContext`.
- Types and OpenAPI documents come from `api/generated/`. Never hand-edit generated files; run
  `pnpm generate:api-types`, which saves eShop's OpenAPI documents and generates the types from
  them. Why: hand edits are lost on regeneration and hide contract drift the tests should catch.
- Every response is validated against the API's contract inside the service, before anything
  reads it. The rules, the contract specs and the few exceptions are in
  [`api-contract-testing.md`](api-contract-testing.md).
- Required plumbing such as `api-version` is added inside the service, never by the caller.
- Methods that return data throw on an unexpected status, with method, path and status in the
  message (`GET /api/catalog/items/7 -> 404`).
- When the status is what a test checks (auth, validation), provide a method that returns it
  instead of throwing.

## 7. Database

- Specs reach the database only through `helpers/db`, using the `db` fixture.
- Every value is a parameter (`$1`, `$2`). Names that can't be parameterized go through
  `identifier()` / `table()` in `db/sql.ts`.
- Take table names from eShop's EF Core mappings, never by guessing the case. Catalog and
  Identity use capitalized names, which must be quoted (`"Catalog"`, `"AspNetUsers"`);
  `orderingdb` uses lowercase names in the `ordering` schema (`ordering.orders`,
  `ordering."orderItems"`).
- Change state through the API; use the database to verify it. Write directly only for state the
  API can't create, and only rows the test owns. Why: direct writes skip eShop's own logic and
  integration events, so other services never react to them.
- Group related writes in `transaction()`. Keep it to SQL: no API calls, browser steps or waits
  inside. Why: a transaction holds its locks until it ends, so anything slow inside it makes eShop
  and other tests wait; and `transaction()` runs the work again when Postgres aborts it for a
  deadlock or serialization conflict, so anything outside the database would happen twice.
- Lock waits fail fast: a statement waiting on another transaction's lock throws after 5 seconds
  (`lock_timeout`, Postgres code `55P03`), and a transaction left idle is ended after 30. A lock
  timeout means two writers share a row; fix the sharing, don't raise the timeout.
- Avoid deadlocks by design rather than with explicit locks: write only rows the test owns,
  delete by the ids it created (never by a name pattern, which parallel workers would overlap),
  and when one transaction writes several rows, write them in id order. Never write rows eShop's
  background processes also write, such as orders past their grace period; change those
  through the API.

## 8. Test data and isolation

- Every test creates the data it changes, named with `uniqueName('prefix')`. Why: tests run fully
  parallel (`fullyParallel: true`) and in any order, against one shared eShop instance.
- Use descriptive prefixes (`uniqueName('checkout-address')`, not `uniqueName('x')`) and realistic
  values (a real-looking street and city, a sensible price), so failures and leftover rows are
  easy to read.
- Seeded eShop data is read-only: read it freely, never modify or delete it. Why: other tests and
  local use of the app depend on it.
- Clean up what you create, preferably in a fixture's teardown; `afterAll` is the fallback.
- Everything runs fully parallel, lifecycle tests included. Each test creates its own resource
  through a fixture, or covers a multi-step flow in one test. Never chain tests that depend on
  each other.
- Serial mode is only for a conflict that isolated test data can't prevent:
  - a background process that updates many records at once (such as eShop's ordering job that
    moves every order past its grace period)
  - a resource that can't be duplicated per test, such as a setting eShop keeps only once
  - assertions on system-wide state (totals, first page of results) that can't be filtered to the
    test's own data
  - a system-wide setting or feature toggle a test has to change
  - external limits: rate limits, quotas, a fixed pool of accounts
  - a fixed value the test must use that the system allows only once

  Every serial `describe` states its conflict in a comment. Why: serial hides failures (one
  failing test skips the rest) and slows the suite, so it must be justified.
- Serial mode only orders tests within one file; other files keep running in other workers. When
  the conflict spans files, move those tests to their own project with `workers: 1` instead.

### Logged-in users

- A spec that only needs someone logged in uses a static user: `test.use({ user: 'alice' })`.
  Static users are listed in `data/users.json` and share one password, `USER_PASSWORD` in `.env`.
- Each worker logs a user in over HTTP the first time one of its tests needs them, saves the
  session to `.auth/<user>-<worker>.json`, and logs them in again once the session is 50 minutes
  old. Why: no session is shared by the whole run, no session outlives the web app's 60-minute
  login cookie, and a worker restarted after a failure logs in fresh.
- Never use a static user for a failed-login test. Why: Identity locks an account for 5 minutes
  after 5 wrong passwords, which would break every parallel test using that user.
- Never use a static user for a test that changes the basket, orders or profile. Why: that state
  belongs to the user, so parallel tests sharing the user would overwrite each other. Those tests
  create their own user.
- A test gets its own user with `test.use({ user: 'new' })`: each test creates a `test-user-…`
  user, starts logged in as them, and deletes the user afterwards. The user is written to
  identitydb (`helpers/setup/test-users.ts`) because eShop's Identity has no registration; this is
  the direct write §7 allows. Tests that create users need the database settings in `.env`.
- Only static users' sessions are saved per worker. A new user exists for one test, so they are
  logged in for that test only.
- A test that needs the logged-in user's details asks for `loggedInUser`; it is the same user,
  static or new. A test with more than one user gets the others from `testData.users.create()`, which
  makes one (not logged in, deleted after the test) in any project, with no browser.
  `logInAs(user)` replaces the browser's session with a fresh login; it takes a created user, a
  static key (`'bob'`) or `loggedInUser`, so a UI test can switch users and back.
- An API that needs a user's token is called through its fixture, bound to the logged-in user:
  `orderingApi.getOrders()`. `orderingApi.as(user)` calls it as another user and
  `orderingApi.anonymous()` with no token, so specs never handle tokens. Each user's token is
  fetched on first use and kept for the test. Tokens come from the public Swagger UI client
  eShop's Identity registers for each protected API, which needs no secret
  (`config/token-clients.ts` names them). Why: the web app's own client needs a secret from
  eShop's configuration, which the suite never copies.
- Orders a test needs to start with come from `testData.orders.place()`, for a buyer the test owns. eShop
  can't delete orders, so they stay under the deleted buyer; never place one for a static user.
- Cleanup also stops background work a test's data would leave queued in eShop, where eShop
  allows it (a test user's orders that haven't started processing are cancelled). Why: work left
  on a shared queue delays every test waiting behind it. A test that needs that work to run lets
  it run, and its timeout covers the work it starts.
- A test that must not be logged in leaves `user` unset. In a `describe` that sets it, give those
  tests a `describe` of their own.
- Every user, static or test-owned, logs in with `USER_PASSWORD`. Why: a person can sign in as
  any user the suite made, and a user left behind by a crashed run is still usable.
- Deleting a test user leaves what other services keep for them: the basket in Redis and orders
  in orderingdb, keyed by the user's id. They belong to a deleted user, so no test or person sees
  them again.
- A static user's password is never changed by the suite: eShop has no endpoint for it, and
  writing it to the database would modify seeded data. Preflight verifies it instead.

## 9. Spec structure

- One feature per file, one `test.describe` per feature or endpoint.
- Test titles read on their own, without their `describe`: `<Feature> - <behaviour and result>`,
  such as `'Catalog - Item list filters by name prefix'` or
  `'Ordering - GET /api/orders returns 401 without a token'`. The feature is the module's name
  for a module's spec (`Catalog`, `Basket`, `Ordering`), otherwise the spec's feature (`Login`).
  Start with a capital letter, use the present tense, no "should", no trailing period, and keep
  it to one line of the report. A test generated in a loop names its value in the title.
- A `test(` call keeps its title, details (`claims()`) and callback on the line it opens, however
  long that line gets: `test('<title>', claims(…), async ({ … }) => {`. Never wrap them one
  argument per line.
- One behavior per test.
- Arrange, act, assert, separated by blank lines.
- No `test.step()` in specs. Steps live inside page object and helper methods, so a spec stays a
  short list of intent-named calls and the report still shows each step.
- Use `beforeEach` for navigation or setup shared by every test in a `describe`. Data a test
  needs comes from fixtures, not hooks.
- Comments only for logic that isn't obvious from the names.
- Tags go only on the `test.describe`: never on a test, in `claims()` or in the title, and every
  test sits inside its feature's describe. Every test has an **area tag**: its module
  (`@<module id>` from `test-tooling/modules.json`) or `@suite` (tests of the suite's own machinery
  and environment, not of eShop). It may add any **cross tags** from `test-tooling/tags/tags.json`:
  `@smoke` (the fast checks that prove the system is up), `@api-contract` (API responses against
  eShop's OpenAPI documents) and `@critical` (an end-to-end flow the business can't do without: a
  customer path or a business risk; a short list chosen by business impact, which blocks nothing
  more than any other test). The list is the catalog rows marked `critical`: a `@critical` test
  claims one, and each is claimed by a `@critical` test ([`scenario-catalog.md`](scenario-catalog.md)).
  A test that claims rows has their module as its first area tag.
  Example: `test.describe('Catalog API contract', { tag: ['@catalog', '@api-contract'] }, …)`.
  A new tag is registered in `tags.json` and gets its Scoped tests checkbox, or `pnpm check:tags`
  fails. Why: `--grep` and the coming report group by these tags, so a test with none, or a typo,
  silently drops out of every scoped run.
- A test whose scenario sets up or observes other modules (a row that crosses services,
  [`scenario-catalog.md`](scenario-catalog.md)) carries its claimed rows' module tag **first**, then
  the tag of each other module it touches: `{ tag: ['@ordering', '@catalog'] }`. Tests with
  different module sets get separate describes. A test that claims no rows has exactly one area tag, and
  `@suite` never combines with a module tag. Reports file the test under its claimed row's module,
  so it counts once; a Scoped tests run ticking any of its modules runs it. Why: a scoped run of
  Catalog should run the tests that would break if Catalog broke, wherever their row lives.
- A test in `tests/ui` or `tests/api` names the scenario-catalog rows it checks with `claims()` in
  its details argument: `test('Catalog - Item list filters by name prefix', claims('CAT-READ-FILTER-NAME-PREFIX', 'api'), ...)`.
  It is the one per-test tag. Claim only what the assertions check. A test written from
  acceptance criteria no row states has no `claims()`; the criteria it covers are proposed as
  rows for the catalog. Rules: [`scenario-catalog.md`](scenario-catalog.md).
- No `test.only`. `test.skip` and `test.fixme` include a reason.
- A known eShop bug is logged in `data/bugs.json` first, with
  `pnpm bugs:add --title "…" --priority <high|medium|low> [--module …] [--found <mining|writing|triage|manual>]
  [--expected …] [--actual …] [--source …]`, which prints its id. The test then wraps only the
  steps where the bug shows: `await knownBug('<bug id>', async () => { … })`. Usually that is one
  assertion, but a bug can surface at a different step depending on the run: an empty 404 makes
  `goto` throw in a headed browser and leaves a blank page in a headless one, so that wrapper
  holds the navigation too. Run a new `knownBug` test both headless and `--headed` before
  committing it.
  - `--found` names the step that logged the bug, not where it was first suspected: `mining` when
    it is logged while mining scenarios, `writing` when a test written for a catalog row fails on
    it (a row marked 'Suspected eShop bug.' included), `triage` when Loop B's writer logs it from
    a failed Regression run, `manual` when a person logs it by hand, outside any loop or skill step.
  - The id is `issue-<year>-<month>-<day>-<5 random digits>`: the date the bug was logged, such as
    `issue-2026-11-25-49350`. `bugs:add` makes it; never write one by hand. Loading `bugs.json`
    rejects any other id. Ids carry no meaning, so put a one-line comment naming the bug above
    each `knownBug` call.
  - While the bug is `open`, a failure there becomes an expected failure.
  - After each run, the known-bugs reporter prints which bugs are still present, look fixed, are
    back after a fix, or have stale wrappers.

  Why: the run stays green while the bug exists, the day eShop fixes it shows up in the summary,
  and nothing else in the test is excused.
  - Put `knownBug` last in a test, or give the bug its own test: nothing after a present bug runs.
    A failure earlier in the test is never excused, but a fixture teardown or `afterEach` that
    fails after a present bug is reported as expected too. One more reason for a test of its own.
  - Once a bug is `fixed` and a run reports its wrapper `stale`, remove the wrapper.
  - A run started with `--reporter=…` replaces the configured reporters and writes no summary.
  - After a run, `pnpm bugs:sync` suggests status changes. `pnpm bugs:sync --apply` reopens a
    fixed bug a test sees again, and drops its `fixedOn`, `fixedBy` and `fix`. It never marks a
    bug fixed: a run can't know who fixed it or with what. A looks-fixed bug is confirmed first
    (the issue fixer's suite pull request, or Loop B for a fix made elsewhere), then marked with
    `pnpm bugs:fix <id> --by <issue-fixer|developer> --fix <link>`. Review the diff of
    `data/bugs.json` like any other change. Tests never write to it.
  - A bug stays in `data/bugs.json` once fixed, so the file is the history of what was fixed.
    The suite tests our fork of eShop (`rrodriguez25/eShop`), where bugs are fixed through pull
    requests: the bug's `fix` holds the link to its pull request (or, for a fix made elsewhere,
    the commit). A fixed bug has `fixedOn` (the day `bugs:fix` marked it), `fixedBy` and `fix`;
    `fixedOn` and `fixedBy` are allowed only on a fixed bug.
  - When eShop removes the behaviour an open bug is about before anyone fixes it (an upstream
    change drops an endpoint or a check), the bug is neither open nor fixed: mark it with
    `pnpm bugs:obsolete <id> --removed-by <link>` in the pull request that retires its tests and
    rows. An obsolete bug has `obsoleteOn` (the day it was marked) and `removedBy` (the change that
    removed the behaviour), both allowed only on an obsolete bug, and stays in the file. A
    `knownBug` wrapper of an obsolete bug fails its test, since the test checks behaviour that is
    gone. A bug that still shows elsewhere stays open: drop the removed cases from its `expected`
    instead. Why: counting it fixed would claim a fix nobody made.

## 10. File organization and naming

- File and folder names are kebab-case: lowercase words joined by dashes. Classes inside are
  PascalCase, functions and variables camelCase, constants UPPER_SNAKE_CASE (`URL_PATH`, `TEXTS`).
  Why: Windows and macOS ignore filename case but Linux CI doesn't, so an import whose case is
  slightly off passes locally and fails in CI; all-lowercase names rule that out.

| Thing | Convention | Example |
| --- | --- | --- |
| Spec | `tests/<layer>/<feature>.<layer>.spec.ts` | `tests/api/catalog.api.spec.ts` |
| Preflight check | `tests/preflight/<check>.preflight.ts` | `tests/preflight/auth.preflight.ts` |
| Reporter | `test-tooling/<area>/reporter.ts`, default export | `test-tooling/bugs/reporter.ts` |
| Static data | `data/<name>.json` | `data/users.json` |
| Page object | `pages/<name>-page.ts`, class `<Name>Page` | `pages/home-page.ts`, class `HomePage` |
| Component | `pages/components/<name>.ts`, class `<Name>`, named as in eShop's source | `pages/components/header-bar.ts`, class `HeaderBar` |
| API service | `api/<name>-api-service.ts`, class `<Name>ApiService` | `api/catalog-api-service.ts` |
| Helper | `helpers/<layer>/<area>.ts` | `helpers/db/catalog.ts` |
| Fixture | Registered in `fixtures/test.ts`, built with a factory from `fixtures/factory.ts` when one fits, named by its kind (below) | `homePage: pageFixture(HomePage)` |
| Doc | `docs/<topic>.md` | `docs/playwright-conventions.md` |
| Tag registry | `test-tooling/tags/tags.json` for `@suite` and the cross tags; module tags come from `test-tooling/modules.json` | `@suite`, `@smoke`, `@api-contract`, `@critical` |
| Scenario catalog | `test-tooling/scenarios/<module>.scenarios.json`, `<module>` an id in `test-tooling/modules.json` | `test-tooling/scenarios/catalog.scenarios.json` |
| Scenario row id | `<PREFIX>-<GROUP>-<SLUG>`, permanent | `CAT-READ-FILTER-NAME-PREFIX` |
| Tooling code | `test-tooling/<area>/<name>.ts` by feature (`scenarios/`, `inventory/`); shared files at `test-tooling/` root | `test-tooling/scenarios/scan.ts` |
| Tooling self-test | `<name>.toolingtest.ts` beside the code it tests, run by `pnpm test:tooling`. Tests the tooling's rules on fake input in temp folders, never the repo's real catalogs (`check:scenarios` checks those) | `test-tooling/scenarios/scan.toolingtest.ts` |

- Folders start flat and are grouped only when an area grows:
  - Page objects move into a subfolder named after the app area once it has several pages,
    following eShop's navigation (`pages/user/orders-page.ts`).
  - Until then, `fixtures/test.ts` keeps one type per group (`PageFixtures`, `ApiFixtures`,
    `DbWorkerFixtures`, `UserFixtures`, `DataFixtures`, with a `…WorkerFixtures` type for a
    group's worker-scoped ones) and defines the fixtures in the same groups and order. A new
    fixture joins its group.
  - Fixtures split by type once `fixtures/test.ts` gets long: `fixtures/page-fixtures.ts` (page
    objects), `api-fixtures.ts` (API services), `db-fixtures.ts`, `user-fixtures.ts` (who is
    logged in, built on `db-fixtures`) and `data-fixtures.ts` (`testData` and its members). `fixtures/test.ts` combines them with `mergeTests` and stays the only file
    specs import. Repeated fixture shapes get a factory in `fixtures/factory.ts` (`pageFixture`,
    `apiServiceFixture`).
- A fixture's name says what kind it is, so a test's parameter list reads at a glance:
  - page object: `<screen>Page` (`cartPage`);
  - API service: `<api>Api` (`catalogApi`, `orderingApi`);
  - test data the test owns, cleaned up where eShop allows: a member of `testData`
    (`testData.catalogItems`, `testData.orders`, `testData.users`), never a fixture of its own;
  - who is logged in: the `user` option, `loggedInUser`, `logInAs`;
  - infrastructure: a plain noun (`db`, `identity`);
  - internal to other fixtures: `_<name>`, registered with `box: true` (`_newUser`); specs never
    ask for one.
  Only what needs setup, teardown, or state per test or per worker is a fixture; a plain lookup
  is a helper function.
- `testData` groups internal fixtures, one per kind of data (`_catalogItems`, `_orders`,
  `_users`), so Playwright still cleans each up in dependency order and reports each failure
  under its member. A test that asks for `testData` sets every member up, so a member:
  - creates nothing until it's called: it hands the test a factory (`create()`, `place()`), never
    a ready-made record;
  - never depends on the browser (`page`, `context`); browser setup is a `helpers/ui` helper;
  - gets anything expensive to open, such as a connection, from a worker-scoped fixture that
    connects on first use, like `db`.

  Why: one name lists all the data a test can own, and setting it up costs nothing until a
  member is used.
- Named exports only. Exception: a reporter's class is its file's default export, because
  Playwright loads reporters that way.
- TypeScript is `strict` with `noUncheckedIndexedAccess`. Avoid `!` and `as`; prefer a check that
  throws with a clear message.

## 11. Configuration

- Every environment variable is read in `config/env.ts`, nowhere else.
- Settings only some commands need (such as the database) are read lazily. Why: the tooling and
  checks that need no eShop (`typecheck`, `check:scenarios`, `check:tags`, `test:tooling`) must run
  without `.env`. UI and API runs do need the database settings: preflight checks every eShop
  database before them.
- No URLs, ports, usernames or passwords outside `config/` and `.env`.
- New variables go in `.env.example` with a placeholder and where to find the value; real values
  stay in `.env`, which is never committed.

## 12. Before committing

```powershell
pnpm typecheck
pnpm check:scenarios              # catalogs and claims
pnpm check:tags                   # every test's tags and the Scoped tests checkboxes
pnpm check:seeded                 # the seeded faults' answer key, when a test is renamed or removed
pnpm test:tooling                 # when test-tooling/ changed
pnpm exec playwright test <spec> --repeat-each=2   # each new or changed spec, headless
```

A test fixed because it passed or failed against the same eShop (its timing, waiting or shared
data) runs with `--repeat-each=3` instead. Why: such a test passes most of the time even unfixed,
so two green runs prove little. The repeats only back up the fix; what proves it is that the test
now waits for what it depends on and owns its data.

All must pass. Locally, run only the specs the change added or changed: never `pnpm test` or a
whole project (`pnpm test:<layer>`), even when a shared fixture, helper or page object changed.
CI does the rest: the Scoped tests workflow runs on every pull request that changes test code,
with the specs it changed and every spec that imports a file it changed (`--only-changed`), so a
change to shared code runs the whole suite. It passes before the pull request merges. The
Regression workflow runs the whole suite, daily on `main` and by hand. Why: a local full run is slow and loads the
one shared eShop enough that tests in other modules fail and pass on a rerun (seen in the first
real loop Write run); CI runs each shard against its own eShop.
