// Builds the report site for one run: the Allure report, the run summary, and on main the history,
// latest, badge and (scheduled runs) coverage. Usage: pnpm report:site, configured by environment
// (docs/reporting.md). Exits 0 whatever the verdict; non-zero only when it can't build the site.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config/paths';
import { parseBugs } from '../test-tooling/bugs/bug-list';
import { isRecord } from '../test-tooling/json';
import { readModules } from '../test-tooling/modules';
import { BUGS_FILE, MODULES_FILE, RUN_RESULTS_FILE, SCHEMA_FILE, TAGS_FILE, TESTS_DIR, repoRelative, SCENARIOS_DIR } from '../test-tooling/paths';
import { loadCatalogs } from '../test-tooling/scenarios/catalog';
import { CRITICAL_TAG, criticalFlows } from '../test-tooling/scenarios/critical';
import { scanTags } from '../test-tooling/tags/scan';
import { addBackButton } from '../test-tooling/report/allure-page';
import { computeCoverage } from '../test-tooling/report/coverage';
import type { RunMetadata } from '../test-tooling/report/metadata';
import { buildSite } from '../test-tooling/report/site';
import type { RunResults } from '../test-tooling/report/types';
import { formatRate } from '../test-tooling/report/verdict';
import { checkRepository } from '../test-tooling/scenarios/repo-check';
import { readTagRegistry } from '../test-tooling/tags/registry';

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`build-report-site: ${name} is not set`);
  return value;
}

function count(name: string): number {
  const value = Number(required(name));
  if (!Number.isInteger(value) || value < 0) throw new Error(`build-report-site: ${name} must be a whole number, got ${process.env[name]}`);
  return value;
}

function isRunResults(value: unknown): value is RunResults {
  return isRecord(value) && typeof value.status === 'string' && typeof value.startTime === 'string'
    && typeof value.durationMs === 'number' && Array.isArray(value.tests)
    && (value.workers === undefined || typeof value.workers === 'number')
    && value.tests.every((t) => isRecord(t) && typeof t.title === 'string' && typeof t.outcome === 'string' && Array.isArray(t.tags));
}

function readRunResults(): RunResults {
  if (!existsSync(RUN_RESULTS_FILE)) {
    // No shard reported: the site still shows the run as INCOMPLETE.
    return { status: 'failed', startTime: new Date().toISOString(), durationMs: 0, tests: [] };
  }
  const value: unknown = JSON.parse(readFileSync(RUN_RESULTS_FILE, 'utf8'));
  if (!isRunResults(value)) throw new Error(`build-report-site: ${repoRelative(RUN_RESULTS_FILE)} is not a run-results file`);
  return value;
}

/** Runs the Allure CLI with allurerc.mjs, which reads its output, history and variables from the environment. */
function generateAllure(dirs: string[], output: string, historyPath: string, metadata: RunMetadata): void {
  const cli = path.join(REPO_ROOT, 'node_modules', 'allure', 'cli.js');
  const variables: Record<string, string> = {
    ALLURE_VAR_Environment: metadata.environment, ALLURE_VAR_Branch: metadata.branch, ALLURE_VAR_eShop: `${metadata.eshopRepository}@${metadata.eshopRef.slice(0, 7)}`, ALLURE_VAR_Suite_commit: metadata.suiteCommit,
    ALLURE_VAR_Playwright: metadata.playwright, ALLURE_VAR_Chromium: metadata.chromium, ALLURE_VAR_Shards: String(metadata.shards),
  };
  execFileSync(process.execPath, [cli, 'generate', ...dirs, '--clean'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...variables, ALLURE_REPORT_NAME: metadata.title, ALLURE_OUTPUT: output, ALLURE_HISTORY_PATH: historyPath },
  });
  // A missing button is cosmetic: warn and publish the report without it.
  const page = path.join(output, 'index.html');
  try {
    writeFileSync(page, addBackButton(readFileSync(page, 'utf8')));
  } catch (error) {
    console.warn(`::warning::${error instanceof Error ? error.message : String(error)}`);
  }
}

const { modules, problems: moduleProblems } = readModules(MODULES_FILE);
const { tags, problems: tagProblems } = readTagRegistry(TAGS_FILE, modules);
const problems = [...moduleProblems, ...tagProblems].filter((p) => p.level === 'error');
if (problems.length > 0) throw new Error(`build-report-site: ${problems.map((p) => p.message).join('; ')}`);

// The catalogs feed the summary's filters and its critical flows: a catalog that fails to load
// leaves its rows out of them, and check:scenarios reports why.
const { catalogs } = loadCatalogs(SCENARIOS_DIR, SCHEMA_FILE, modules);
const scenarioRows = new Map(catalogs.flatMap((catalog) =>
  catalog.scenarios.map((row) => [row.id, { module: catalog.module, kind: row.kind, source: row.source }] as const)));
// A flow is tested when a @critical test in the specs claims it, whether or not this run ran it.
const criticalTests = scanTags(TESTS_DIR, REPO_ROOT).tests.filter((test) => test.tags.includes(CRITICAL_TAG));
const flows = criticalFlows(catalogs).map((flow) => ({ ...flow, tested: criticalTests.some((test) => test.claimedIds.includes(flow.id)) }));

const resultsRoot = required('ALLURE_RESULTS_DIR');
const allureResultDirs = existsSync(resultsRoot)
  ? readdirSync(resultsRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(resultsRoot, d.name))
  : [];
const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const repository = process.env.GITHUB_REPOSITORY ?? 'local/eshop-playwright-tests';
const sha = process.env.GITHUB_SHA ?? 'main';
const siteUrl = required('SITE_URL').replace(/\/+$/, '');
const runFolder = required('RUN_FOLDER');

const outcome = buildSite({
  siteDir: path.resolve(required('SITE_DIR')),
  runFolder,
  siteUrl,
  runResults: readRunResults(),
  labels: {
    areas: new Set(tags.filter((t) => t.kind === 'area').map((t) => t.tag)),
    tags: new Set(tags.map((t) => t.tag)),
    catalogFiles: new Map(modules.map((m) => [m.prefix, repoRelative(path.join(SCENARIOS_DIR, `${m.id}.scenarios.json`))])),
    moduleByPrefix: new Map(modules.map((m) => [m.prefix, m.id])),
    blobBase: `${server}/${repository}/blob/${sha}/`,
  },
  scenarioRows,
  criticalFlows: flows,
  allureResultDirs,
  expectedTests: count('EXPECTED_TESTS'),
  shards: count('SHARDS'),
  shardsReported: count('SHARDS_REPORTED'),
  isMain: process.env.GITHUB_REF === 'refs/heads/main',
  isScheduled: process.env.GITHUB_EVENT_NAME === 'schedule',
  isScoped: process.env.SCOPED === 'true',
  isSeeded: process.env.SEEDED_FAULTS === 'true',
  coverageRequested: process.env.MEASURE_COVERAGE === 'true',
  env: process.env,
  generateAllure,
  bugs: parseBugs(JSON.parse(readFileSync(BUGS_FILE, 'utf8'))),
  coverage: () => computeCoverage(checkRepository(), new Date().toISOString(), sha.slice(0, 7)),
});

const { verdict } = outcome;
const health = verdict.health === null ? '—' : formatRate(verdict.health);
const readiness = { READY: 'Ready', BLOCKED: 'Blocked', INCOMPLETE: 'Incomplete' }[verdict.kind];
const reasons = verdict.kind === 'INCOMPLETE' ? ` (${verdict.reasons.join('; ')})` : '';
const line = `Merge readiness: ${readiness} · ${health} health${reasons}`;
console.log(line);
const summaryUrl = `${siteUrl}/${runFolder}/summary/`;
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${line}\n\n- [Run summary](${summaryUrl})\n`);
}
