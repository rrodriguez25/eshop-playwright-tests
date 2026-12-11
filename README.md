# eShop Playwright Tests

A Playwright and TypeScript test suite for [eShop](https://github.com/dotnet/eShop), Microsoft's
.NET reference application. It covers the web UI and the HTTP APIs, and is built to run in parallel
and in CI.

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
| `config/` | Environment configuration, read from `.env` locally and from variables in CI. |
| `tests/preflight` | Checks that run before the browser tests, such as every user in `data/users.json` logging in. |
| `tests/ui` | Browser tests (Chromium project). |
| `tests/api` | API tests (no browser). |
| `tests/db` | Database tests, including a sanity check that each eShop database is reachable and readable. |
| `test-tooling/` | The scenario catalog: per-module lists of eShop behaviours, the screens and endpoints discovered from eShop's source, and the check and report that show which behaviours each test layer covers. See [`docs/scenario-catalog.md`](docs/scenario-catalog.md). |
| `scripts/` | The commands behind the `pnpm` scripts: saving eShop's OpenAPI documents, generating the inventory, checking and reporting on the catalog. |

## Getting started

### Prerequisites

- Node.js 26 LTS (see `.nvmrc`)
- pnpm (`npm install -g pnpm`)
- .NET 11 SDK (eShop's `global.json` requires 11.0.100 or later)
- Docker Desktop, running

### Run eShop

```powershell
git clone https://github.com/dotnet/eShop.git
cd eShop
dotnet run --project src/eShop.AppHost/eShop.AppHost.csproj
```

The first run builds the solution and pulls the PostgreSQL, Redis and RabbitMQ containers, so it
takes a few minutes. When it is up, the console prints an Aspire dashboard link, and the services
listen on:

| Service | URL |
| --- | --- |
| Web app | `https://localhost:7298` |
| Catalog API | `http://localhost:5222` |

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

The database tests read the same values from `.env`: set `DB_PORT` to the host port and
`DB_PASSWORD` to the password. Both change if the PostgreSQL container is recreated.

### Run the tests

```powershell
pnpm install
pnpm exec playwright install chromium
Copy-Item .env.example .env
```

The defaults in `.env.example` match the URLs above. Browser tests also need `USER_PASSWORD`, the
password of the users in `data/users.json`. eShop seeds `alice` and `bob` with `Pass123$` (see its
`src/Identity.API/UsersSeed.cs`). Then:

```powershell
pnpm test            # everything
pnpm test:preflight  # checks that run before the browser tests
pnpm test:ui         # browser tests (runs preflight first)
pnpm test:api        # API tests
pnpm test:db         # database tests
pnpm report          # open the HTML report
```

The scenario catalog's commands need neither eShop nor `.env`, except `inventory:generate`, which
reads your eShop clone from `ESHOP_SOURCE_DIR`:

```powershell
pnpm check:scenarios           # check the catalogs and every claims() in the specs
pnpm scenarios:report catalog  # rows, claiming tests, covered/blocked/missing per layer
pnpm inventory:generate        # rebuild the screen and endpoint lists from eShop's source
pnpm test:tooling              # the catalog tooling's own tests
```

### CI

- **CI** (`.github/workflows/ci.yml`), on every push to `main` and every pull request: typecheck,
  the tooling and loop tests, and `check:scenarios`. It needs no eShop.
- **Regression** (`.github/workflows/regression.yml`), started by hand from the Actions tab: typechecks
  the suite first, then checks out eShop at the commit pinned in the workflow, starts its AppHost with
  `ESHOP_USE_HTTP_ENDPOINTS=1` (every service on its http port, no certificate), writes `.env`
  from the running containers and runs the whole suite in 2 shards (each on its own runner with
  its own eShop), or only `@smoke` in one job when started with `scope: smoke`. A report job
  merges the shards into one HTML report and known-bugs summary, published to GitHub Pages,
  linked from the run's summary and listed at
  https://rrodriguez25.github.io/eshop-playwright-tests/ for 14 days; each shard's eShop log is
  attached to the run. It needs the repository secret `USER_PASSWORD`.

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

- [x] Project structure, fixtures, smoke tests
- [ ] Catalog, basket and checkout UI flows
- [ ] Catalog and ordering API tests
- [ ] Test data set up through the API
- [ ] eShop started in GitHub Actions, with sharded runs and a merged HTML report
- [ ] AI-assisted failure triage

## Credits

eShop is © Microsoft and the .NET Foundation, released under the MIT license. This repository
contains only tests; it does not include or modify eShop's source.

## License

Copyright © 2026 Raciel Rodriguez. All rights reserved.

This repository is public so its work can be viewed. No license is granted to copy, modify,
distribute or reuse any part of it, including the code, documentation and AI skills, without
written permission.
