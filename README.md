# eShop Playwright Tests

[![Regression: merge readiness and health](https://rrodriguez25.github.io/eshop-playwright-tests/badge/readiness.svg)](https://rrodriguez25.github.io/eshop-playwright-tests/latest/summary/)
[![Critical flows passing](https://rrodriguez25.github.io/eshop-playwright-tests/badge/critical-flows.svg)](https://rrodriguez25.github.io/eshop-playwright-tests/latest/summary/)

A Playwright and TypeScript test suite for [eShop](https://github.com/dotnet/eShop), Microsoft's
.NET reference application. It covers the web UI and the HTTP APIs, and is built to run in parallel
and in CI. It tests [our fork of eShop](https://github.com/rrodriguez25/eShop), where the bugs the
suite finds are fixed through pull requests.

## Stack

- Playwright Test, TypeScript
- eShop (.NET Aspire, PostgreSQL, Redis, RabbitMQ), run locally in Docker
- GitHub Actions
- Playwright MCP (`.mcp.json`), so AI agents explore the live app and take locators from the real
  page when writing page objects

## Architecture

| Folder | Purpose |
| --- | --- |
| `pages/` | Page objects. Each page owns its locators and actions; tests never touch raw selectors. |
| `api/` | Typed API service classes and generated OpenAPI types (`api/generated/`). Run `pnpm generate:api-types` to regenerate from live specs. |
| `auth/` | Logs users in to eShop's Identity over HTTP, without a browser, and keeps one session per user per worker. |
| `db/` | PostgreSQL access: `DbClient` opens a connection pool per eShop database on first use; each `Database` runs parameterized queries and transactions. |
| `data/` | Static test data, such as the users in `users.json` that tests log in as. |
| `fixtures/` | Custom Playwright fixtures that hand page objects, API services, logged-in sessions and the `db` client to tests. |
| `helpers/setup` | Test data utilities (e.g. `uniqueName`) and setup that spans layers. Every test creates its own uniquely named data so tests run in parallel safely. |
| `helpers/db`, `helpers/api`, `helpers/ui` | Reusable steps built on the database layer, the API services and page objects. Only `helpers/db` contains SQL. |
| `helpers/` root | General utilities with no eShop ties. |
| `config/` | Environment configuration, read from `.env`. In CI the shared setup workflow writes `.env` from the running eShop and the `USER_PASSWORD` secret. |
| `tests/preflight` | Checks that run before the browser and API tests: every user in `data/users.json` logs in, and every eShop database answers. |
| `tests/ui` | Browser tests (Chromium project). |
| `tests/api` | API tests (no browser). |
| `tests/db` | Database tests: the suite's own database code (transactions, locking, test users). Whether each eShop database answers is a preflight check. |
| `test-tooling/` | The scenario catalog: per-module lists of eShop behaviours, the screens and endpoints discovered from eShop's source, and the check and report that show which behaviours each test layer covers. See [`docs/scenario-catalog.md`](docs/scenario-catalog.md). Also the code behind the Regression report site ([`docs/reporting.md`](docs/reporting.md)). |
| `scripts/` | The commands behind the `pnpm` scripts: saving eShop's OpenAPI documents, generating the inventory, checking and reporting on the catalog. |
| `loop/` | The loop scripts that run the AI agents unattended (Loop A: Write, Mine, Harvest), with each agent's permissions and the hooks that keep it in bounds. See [`docs/loop-system.md`](docs/loop-system.md). |
| `.github/` | The CI, Regression and Scoped tests workflows, the shared setup they call, and the scripts that start eShop, select tests and publish the report. |

## Getting started

### Prerequisites

- Node.js 26 LTS (see `.nvmrc`)
- pnpm (`npm install -g pnpm`)
- .NET 11 SDK (eShop's `global.json` requires 11.0.100 or later)
- Docker Desktop, running

### Run eShop

```powershell
git clone https://github.com/rrodriguez25/eShop.git
cd eShop
git remote add upstream https://github.com/dotnet/eShop.git
dotnet run --project src/eShop.AppHost/eShop.AppHost.csproj
```

The first run builds the solution and pulls the PostgreSQL, Redis and RabbitMQ containers, so it
takes a few minutes. When it is up, the console prints an Aspire dashboard link, and the services
listen on:

| Service | URL |
| --- | --- |
| Web app | `https://localhost:7298` |
| Catalog API | `http://localhost:5222` |
| Ordering API | `http://localhost:5224` |
| Identity | `https://localhost:5243` |

### Stop eShop

The AppHost runs eShop's .NET services as local processes and its infrastructure (PostgreSQL,
Redis, RabbitMQ) as containers. Press `Ctrl+C` in its terminal to stop everything it started.
PostgreSQL and RabbitMQ are persistent containers and keep running so the next start is faster;
stop them in Docker Desktop to free memory. Stop them, don't delete them: deleting the PostgreSQL
container or its volume removes the data. To start again, run the AppHost; it starts the
containers itself.

### Database

eShop stores its data in PostgreSQL, in the databases `catalogdb`, `identitydb`, `orderingdb`
and `webhooksdb`. Table names are capitalized, so quote them in SQL (`select * from "Catalog"`).

```bash
# Container name, host port and password
docker ps --filter name=postgres --format "{{.Names}}"
docker port <container> 5432
docker exec <container> printenv POSTGRES_PASSWORD

# SQL prompt inside the container
docker exec -it <container> sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U postgres -d catalogdb'
```

From a GUI client (for example Microsoft's PostgreSQL extension for VS Code), connect to
`127.0.0.1` on the host port above as user `postgres`, with SSL disabled.

The tests read the same values from `.env`: set `DB_PORT` to the host port and `DB_PASSWORD` to
the password. The database tests need them, and so do the browser and API tests, because the
preflight checks every eShop database before they run. Both change if the PostgreSQL container is recreated.

### Run the tests

```powershell
pnpm install
pnpm exec playwright install chromium
Copy-Item .env.example .env
```

The defaults in `.env.example` match the URLs above. Browser and API tests also need `DB_PORT` and `DB_PASSWORD` (above) and `USER_PASSWORD`, the
password of the users in `data/users.json`. eShop seeds `alice` and `bob` with `Pass123$` (see its
`src/Identity.API/UsersSeed.cs`). Then:

```powershell
pnpm test            # everything
pnpm test:preflight  # checks that run before the browser and API tests
pnpm test:ui         # browser tests (runs preflight first)
pnpm test:api        # API tests (runs preflight first)
pnpm test:db         # database tests
pnpm test:contract   # API responses checked against eShop's OpenAPI documents
pnpm report          # open the HTML report
pnpm report:site     # build the Regression report site from a run's results (docs/reporting.md)
```

Known eShop bugs are listed in `data/bugs.json`; the conventions say how a test marks one:

```powershell
pnpm bugs:add --title "…" --priority <high|medium|low>  # log a bug, prints its id
pnpm bugs:sync                 # after a run: suggest status changes (--apply reopens bugs back after a fix)
pnpm bugs:fix <id> --by <issue-fixer|developer> --fix <link>  # mark a confirmed fix
pnpm bugs:obsolete <id> --removed-by <link>  # eShop removed the behaviour before it was fixed
```

The scenario catalog's commands need neither eShop nor `.env`, except `inventory:generate`, which
reads your eShop clone from `ESHOP_SOURCE_DIR`:

```powershell
pnpm check:scenarios           # check the catalogs and every claims() in the specs
pnpm check:tags                # check every test's tags and the Scoped tests checkboxes
pnpm check:seeded              # check the seeded faults' answer key (docs/seeded-faults.md)
pnpm scenarios:report catalog  # rows, claiming tests, covered/blocked/missing per layer
pnpm scenarios:report catalog --unclaimed  # also the tests that claim no row
pnpm inventory:generate        # rebuild the screen and endpoint lists from eShop's source
pnpm eshop:pins                # ESHOP_REF is the fork's main and seeded-faults sits on it
pnpm test:tooling              # the catalog tooling's own tests
pnpm test:loop                 # the loop scripts' own tests
```

### CI

- **CI** (`.github/workflows/ci.yml`), on every push to `main` and every pull request: typecheck,
  the tooling and loop tests, `check:scenarios`, `check:tags` and `check:seeded`. It needs no eShop.
- **Regression** (`.github/workflows/regression.yml`), daily at 09:05 UTC (4:05 am EST) on `main`, and by hand
  from the Actions tab (Run workflow: pick the branch): always the whole suite, in 2 shards. Its history and reports are
  full runs only. Each run publishes an Allure report and a run summary saying whether it is
  Ready or Blocked (any new failure blocks) and its Regression health (known eShop bugs counted as
  failures). Main's runs feed the trend, the
  [latest summary](https://rrodriguez25.github.io/eshop-playwright-tests/latest/summary/) and the
  badge above; the daily run also measures
  [coverage](https://rrodriguez25.github.io/eshop-playwright-tests/coverage/), as does a run by hand on
  `main` with "measure coverage" ticked. A run on another
  branch publishes its own report and changes none of these. Rules:
  [`docs/reporting.md`](docs/reporting.md). **Seed faults** runs it against our fork's
  `seeded-faults` branch, with faults planted on purpose, so the report shows real failures to
  triage; on `main` too, without touching main's trend, badge or coverage. Its results are checked against an answer key: [`docs/seeded-faults.md`](docs/seeded-faults.md).
- **Scoped tests** (`.github/workflows/scoped-tests.yml`): part of the suite.
  - By hand from the Actions tab: tick the tags to run, one checkbox per registered tag: each
    module (`catalog`, `basket`, `ordering`, `identity`, `webhooks`, `assistant-bot`), `suite`,
    `smoke` (ticked by default) and `api-contract`. Optionally type another tag or pattern in
    `other`, such as a catalog row's id. The selection is joined into one `--grep`; nothing selected fails the run.
  - On every pull request that changes test code: the specs it changed and every spec that imports
    a file it changed (`--only-changed`), so a change to shared code runs the whole suite. A pull
    request that changes the CI workflows runs `@smoke` in 2 shards instead.
  - A first job lists the selection: no test means eShop never starts, and up to 60 tests run in
    one shard.
  - Publishes the Allure report and a run summary with a verdict for the tests it selected, like
    Regression, but never touches the trend, badge, `latest/` or coverage.
- Both call **Setup eShop tests** (`.github/workflows/setup-eshop-tests.yml`), which holds the
  shared steps. Each shard typechecks the suite, checks out eShop at the commit pinned there,
  starts its AppHost with `ESHOP_USE_HTTP_ENDPOINTS=1` (every service on its http port, no
  certificate), writes `.env` from the running containers and runs its share of the tests. A
  report job merges the shards into one HTML report and known-bugs summary, published to GitHub
  Pages, linked from the run's summary and listed at
  https://rrodriguez25.github.io/eshop-playwright-tests/ for 14 days, labelled `regression`,
  `regression-<branch>`, `tags` or `pr-<number>`. Each shard's eShop log is attached to the run. It needs the repository
  secret `USER_PASSWORD`.

## Conventions

[`docs/playwright-conventions.md`](docs/playwright-conventions.md) defines how tests are written
here: the layers and what each may use, locator and assertion rules, test data isolation for
parallel runs, naming, and the checks before a commit. Rules specific to this project include
their reason.

## AI workflow

[`docs/ai-workflow.md`](docs/ai-workflow.md) describes how AI agents write and maintain the suite:
conventions as the rules, small single-purpose skills as the procedures, and agents as roles with
limited permissions, from scenario discovery through review. Page objects are mapped from eShop's
source code and confirmed against the live page.

## Roadmap

### Foundation

- [x] Project structure: page objects, API services, fixtures, database layer, conventions
- [x] Logged-in users: static users plus a fresh user per test, logged in over HTTP; API access
  tokens per user
- [x] Test data the test owns, cleaned up afterwards: users in the database, orders through the
  Ordering API
- [x] Known eShop bugs tracked in `data/bugs.json` (11 logged), with expected-failure wrappers and
  a report after each run
- [ ] Basket API tests: Basket's API is gRPC, so it needs a gRPC client and its endpoints added to
  the inventory

### Coverage

Scenario catalog rows per module, and how many have tests.

- [x] Catalog: UI 2/2, API 16/17 (1 blocked by a known bug)
- [x] Basket: UI 26/27 (1 blocked)
- [x] Ordering: UI 21/23 (2 blocked), API 27/36 (8 blocked, 1 missing)
- [ ] Identity: 48 rows mined; UI 2/33 and API 1/33 have tests (writing them next)
- [ ] Shopping assistant: module added, tested with the AI turned off only
- [ ] Webhooks: module and its 4 API endpoints added, no rows yet; eShop's sample client app is
  out of scope (tests stand in for a partner)

### AI tooling

- [x] Scenario catalog: modules, inventory generated from eShop's source, `claims()`,
  `check:scenarios`, coverage reports
- [x] Skills: scenario discovery, page-object mapping, test writer, test-data seeder, test
  reviewer, loop launcher
- [x] Agents with their own permissions: scenario miner, test writer, test reviewer, failure
  triager
- [x] Loop A, unattended runs that open pull requests: Write (tests for approved rows), Mine (new
  catalog rows from eShop's source and the running app), Harvest (rows for existing tests)
- [ ] First Loop A Write run that takes a full batch through review (identity's missing rows)
- [x] Loop B: failure triage that sorts each failure of a Regression run into test issue, eShop bug
  or environment problem, fixes the tests and logs the bugs in a pull request, and on a
  seeded-faults run scores itself against the answer key (the Loop B triage page)
- [ ] First Loop B run on a seeded-faults Regression run

### CI

- [x] CI on every pull request: typecheck, tooling and loop tests, catalog check
- [x] Regression in GitHub Actions: eShop started in the runner, always the whole suite in 2
  shards, one merged HTML report on GitHub Pages
- [x] Scoped tests: by tag by hand (`@smoke` by default), and on every pull request that changes
  test code, only the specs it affects (`--only-changed`), in 1 or 2 shards by size
- [x] One shared setup workflow (Setup eShop tests) behind both, so eShop's start, the shards
  and the report are written once
- [x] Daily scheduled Regression run on `main`
- [x] Area tags (its module, or `@suite`; the owner first, then each module a test crosses into)
  and cross tags (`@smoke`, `@api-contract`, `@critical` for the critical flows), checked by `check:tags`, with a Scoped tests checkbox per tag
- [x] Preflight gates the browser and API tests: static users log in, eShop's databases answer
- [ ] A layer choice (ui / api / db) in Scoped tests, or an `@api` tag
- [x] Allure report: run history, trends and flaky tests (also the test history Loop B needs), with
  a run summary (merge readiness and regression health, failures by category) and a coverage page

## Credits

eShop is © Microsoft and the .NET Foundation, released under the MIT license. This repository
contains only tests; it does not include eShop's source. Fixes to eShop live in the fork,
[rrodriguez25/eShop](https://github.com/rrodriguez25/eShop).

## License

Copyright © 2026 Raciel Rodriguez. All rights reserved.

This repository is public so its work can be viewed. No license is granted to copy, modify,
distribute or reuse any part of it, including the code, documentation and AI skills, without
written permission.
