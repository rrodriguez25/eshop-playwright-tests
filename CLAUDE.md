# eshop-playwright-tests

Playwright and TypeScript test suite for Microsoft's eShop reference app. This is a public
portfolio project. The README covers setup, running eShop, the database and the folder layout;
read it before changing anything.

## Ground rules

- Everything here is written from scratch. Never copy code, skills, prompts or internal
  documentation from an employer's repository, and never cite one as a source.
- This repo contains only tests. Never copy eShop's source here or change it from here. The suite
  tests our fork, `rrodriguez25/eShop`, where logged bugs are fixed only through pull requests in
  the fork; it lives in its own clone (`C:\GitHub\eShop` on the author's machine, `origin` the
  fork, `upstream` Microsoft's `dotnet/eShop`).
- No secrets in the repo. `.env` is gitignored; `.env.example` holds only local URLs.

## Toolchain

- Node 26 (`.nvmrc`), pnpm (version pinned in `package.json`). Use pnpm, never npm or yarn.
- `pnpm test`, `pnpm test:ui`, `pnpm test:api`, `pnpm typecheck`, `pnpm report`.
- Tags: `pnpm check:tags` (every test's tags and the Scoped tests checkboxes against
  `test-tooling/tags/tags.json` and the modules).
- Seeded faults: `pnpm check:seeded` (the answer key `data/seeded-faults.json` against the
  suite's test titles). Regression's Seed faults box tests the fork's `seeded-faults` branch;
  rules in `docs/seeded-faults.md`. Loop B's triager must never read the key; only `loop-b.sh`
  reads it, after the triage, to score it (`docs/loop-system.md`, "Loop B").
- Scenario catalog: `pnpm check:scenarios`, `pnpm scenarios:report [module] [--unclaimed]`,
  `pnpm inventory:generate` (needs `ESHOP_SOURCE_DIR` in `.env`), `pnpm test:tooling`. Scripts in
  `scripts/*.ts` run with `tsx`.
- eShop must be running for tests to pass: start it with
  `dotnet run --project src/eShop.AppHost/eShop.AppHost.csproj` from the eShop clone.
  Web app `https://localhost:7298`, Catalog API `http://localhost:5222`.
- Playwright MCP (`.mcp.json`, pinned dev dependency `@playwright/mcp`) drives a real browser
  against eShop. Use it to explore a page and read its accessibility snapshot before writing
  page objects. If it reports a missing browser, call its `browser_install` tool.

## Structure

- `pages/`: page objects. `api/`: API clients and generated types. `db/`: PostgreSQL access
  (`DbClient` with one pool per eShop database, `Database` with `query`, `queryOne`, `execute`,
  `transaction`). `fixtures/test.ts`: the `test` and `expect` every spec imports, including the
  worker-scoped `db` fixture. `config/`: environment (`env.ts`) and repo-root paths (`paths.ts`).
  `auth/`: logs users in to Identity over HTTP and keeps one session per user per worker.
  `data/`: static test data (`users.json`).
- `helpers/`: `setup/`, `db/`, `api/`, `ui/` and general utilities at the root. Where a new
  helper goes is decided by the Helpers section of the conventions.
- `tests/ui` runs in the `chromium` project, `tests/api` in `api`, `tests/db` in `db`
  (`pnpm test:db`). Database tests need `DB_PORT` and `DB_PASSWORD` in `.env`.
- `tests/preflight` runs in `preflight` (`pnpm test:preflight`), which `chromium` and `api` depend
  on: every static user logs in and every eShop database answers. UI and API tests therefore need
  `USER_PASSWORD` and the database settings in `.env`; a spec logs in with
  `test.use({ user: 'alice' })`.
- Every test's `test.describe` carries an area tag (its module, or `@suite`) plus any cross tags
  (`@smoke`, `@api-contract`, `@critical`); a test that crosses modules adds each module it touches after its
  owner's: conventions §9.
- Specs import `test` and `expect` from `fixtures/test`, never from `@playwright/test`.
- `test-tooling/`: the scenario catalog. `modules.json` (the module list), `scenarios/` (one
  `<module>.scenarios.json` of behaviour rows per module), `inventory/` (screens and endpoints
  generated from eShop, plus a hand-kept supplement), and the code behind the check and report.
  Tests name the rows they check with `claims()` from `fixtures/test`. Rules:
  `docs/scenario-catalog.md`.
- `test-tooling/report/` builds the Regression report site (Allure report, run summary with the
  merge readiness and regression health, coverage page, history); rules in `docs/reporting.md`.
- `tests/api/<api>-contract.api.spec.ts` (`@api-contract`, `pnpm test:contract`): how every API
  response is checked against eShop's OpenAPI documents, and the few exceptions. Rules:
  `docs/api-contract-testing.md`; read it before changing an API service or its contract spec.

## Conventions

Follow `docs/playwright-conventions.md` for every test, page object, service and helper. It is
imported below so it is always in context:

@docs/playwright-conventions.md

## Skills

Project skills live in `.claude/skills/<name>/SKILL.md` and agents in `.claude/agents/<name>.md`.
`docs/ai-workflow.md` describes the plan: which skills and agents exist or are planned, what each
may do, and how page objects are mapped from eShop's source and the live page. Skills are written
one at a time from real work. They describe how to do a task and point to the conventions above;
they never restate or override them.
