import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { makeTempDir } from '../test-support';
import type { CoverageReport } from './coverage';
import { allureFlakyTitles, allureTestLinks, buildSite, type SiteInput } from './site';
import type { RunResults, TestRecord } from './types';

let line = 0;
function record(overrides: Partial<TestRecord> = {}): TestRecord {
  line += 1;
  return {
    title: `Catalog › Catalog - Test ${line}`, file: 'tests/api/catalog.api.spec.ts', line, project: 'api', tags: ['@catalog'],
    claims: [], outcome: 'expected', status: 'passed', retries: 0, durationMs: 100, knownBug: null, error: null, steps: [],
    evidence: {}, ...overrides,
  };
}
const preflight = () => record({ title: 'Static users › Static users - alice logs in', file: 'tests/preflight/auth.preflight.ts', project: 'preflight', tags: ['@suite'] });
const fullName = (r: TestRecord) => `${r.file.replace(/^tests\//, '')} › ${r.title}`;

const COVERAGE: CoverageReport = {
  measuredAt: '2026-12-14T04:00:00Z', commit: 'abc',
  totals: { screens: { covered: 1, total: 2 }, endpoints: { covered: 1, total: 1 }, scenarios: { covered: 3, total: 4 }, ui: { covered: 2, total: 2 }, api: { covered: 1, total: 2 }, rows: { covered: 3, total: 4 }, status: 'moderate' },
  modules: [],
};

interface Setup {
  input: SiteInput;
  siteDir: string;
  historyPaths: string[];
}

function setup(tests: TestRecord[], overrides: Partial<SiteInput> = {}, flaky: string[] = []): Setup {
  const root = makeTempDir();
  const siteDir = path.join(root, 'site');
  const resultsDir = path.join(root, 'allure-results', 'shard-1');
  const evidenceDir = path.join(root, 'evidence');
  mkdirSync(resultsDir, { recursive: true });
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(path.join(evidenceDir, '0-screenshot.png'), 'png');
  const historyPaths: string[] = [];
  const runResults: RunResults = { status: 'passed', startTime: '2026-12-14T04:00:00.000Z', durationMs: 60_000, tests };
  const input: SiteInput = {
    siteDir, runFolder: 'runs/2026-12-14-regression-1-1', siteUrl: 'https://o.github.io/r', runResults,
    labels: { areas: new Set(['@catalog', '@suite']), tags: new Set(['@catalog', '@suite']), catalogFiles: new Map(), blobBase: 'https://github.com/o/r/blob/abc/' },
    allureResultDirs: [resultsDir], expectedTests: tests.length, shards: 1, shardsReported: 1,
    isMain: true, isScheduled: true, env: { GITHUB_RUN_ID: '1', GITHUB_SHA: 'abc' }, evidenceDir,
    generateAllure: (_dirs, output, historyPath) => {
      historyPaths.push(historyPath);
      mkdirSync(path.join(output, 'data', 'test-results'), { recursive: true });
      writeFileSync(path.join(output, 'index.html'), '<html>allure</html>');
      tests.forEach((t, i) => writeFileSync(path.join(output, 'data', 'test-results', `id${i}.json`),
        JSON.stringify({ id: `id${i}`, fullName: fullName(t), isRetry: false, flaky: flaky.includes(t.title) })));
      mkdirSync(path.dirname(historyPath), { recursive: true });
      writeFileSync(historyPath, `${existsSync(historyPath) ? readFileSync(historyPath, 'utf8') : ''}{"allure":"run"}\n`);
    },
    coverage: () => COVERAGE,
    ...overrides,
  };
  return { input, siteDir, historyPaths };
}

const read = (siteDir: string, file: string) => readFileSync(path.join(siteDir, file), 'utf8');

test('Site - A complete main run writes summary, history, latest and badge', () => {
  const { input, siteDir } = setup([preflight(), record(), record({ outcome: 'unexpected', status: 'failed', evidence: { screenshot: '0-screenshot.png' } })]);

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'NO-GO');
  assert.ok(read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html').includes('NO-GO'));
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-1-1/summary/evidence/0-screenshot.png')));
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-1-1/allure/index.html')));
  assert.ok(existsSync(path.join(siteDir, 'latest/summary/index.html')));
  assert.ok(read(siteDir, 'badge/readiness.svg').includes('NO-GO 66.6%'));
  const history = read(siteDir, 'history/summary-history.jsonl').trim().split('\n');
  assert.equal(history.length, 1);
  assert.match(history[0] ?? '', /"verdict":"NO-GO"/);
  assert.match(history[0] ?? '', /"areas":\{"suite":\{"passed":1,"failed":0\},"catalog":\{"passed":1,"failed":1\}\}/);
  assert.equal(read(siteDir, 'history/history.jsonl'), '{"allure":"run"}\n');
  assert.ok(read(siteDir, 'coverage/index.html').includes('Measured 2026-12-14'));
  assert.equal(read(siteDir, 'history/coverage-history.jsonl').trim().split('\n').length, 1);
  assert.match(read(siteDir, 'history/coverage-history.jsonl'), /"scenariosCovered":3,"scenariosOwed":4,"tests":3/);
});

test('Site - Coverage history records the tests playwright test --list counted', () => {
  // The listed count, not the tests that reported: a test generated in a loop counts once per value.
  const { input, siteDir } = setup([record()], { expectedTests: 325 });

  buildSite(input);

  assert.match(read(siteDir, 'history/coverage-history.jsonl'), /"tests":325\}/);
});

test('Site - Summary links each test to its page in the Allure report', () => {
  const failing = record({ outcome: 'unexpected', status: 'failed' });
  const { input, siteDir } = setup([preflight(), failing]);

  buildSite(input);

  assert.ok(read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html').includes('href="../allure/#id1"'));
});

test('Site - A branch run writes only its run folder', () => {
  const { input, siteDir } = setup([preflight(), record()], { isMain: false, runFolder: 'runs/2026-12-14-regression-feat-x-2-1' });

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'GO');
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-feat-x-2-1/summary/index.html')));
  for (const folder of ['history', 'latest', 'badge', 'coverage']) {
    assert.equal(existsSync(path.join(siteDir, folder)), false, folder);
  }
});

test('Site - A branch run passes a copy of main\'s Allure history', () => {
  const { input, siteDir, historyPaths } = setup([preflight(), record()], { isMain: false });
  mkdirSync(path.join(siteDir, 'history'), { recursive: true });
  writeFileSync(path.join(siteDir, 'history', 'history.jsonl'), '{"main":1}\n');
  writeFileSync(path.join(siteDir, 'history', 'summary-history.jsonl'), '');

  const outcome = buildSite(input);

  const received = historyPaths[0] ?? '';
  assert.ok(!path.resolve(received).startsWith(path.resolve(siteDir, 'history')), received);
  assert.equal(read(siteDir, 'history/history.jsonl'), '{"main":1}\n');
  assert.equal(read(siteDir, 'history/summary-history.jsonl'), '');
  assert.equal(outcome.plan.appendHistory, false);
  assert.ok(read(siteDir, `${input.runFolder}/summary/index.html`).includes('this run is not in it'));
});

test('Site - Allure-flaky failures are categorised Flaky and still fail the gate', () => {
  const wobbly = record({ title: 'Catalog › Catalog - Wobbly', outcome: 'unexpected', status: 'failed' });
  const tests = [preflight(), ...Array.from({ length: 7 }, () => record()), wobbly];
  const { input, siteDir } = setup(tests, {}, [wobbly.title]);

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.passRate, 8 / 9);
  assert.equal(outcome.verdict.kind, 'NO-GO');
  assert.match(read(siteDir, `${input.runFolder}/summary/index.html`), /<tr data-category="flaky" hidden>[\s\S]*?Catalog - Wobbly/);
  assert.match(read(siteDir, 'history/summary-history.jsonl'), /"flakyTests":\["Catalog › Catalog - Wobbly"\]/);
  assert.match(read(siteDir, 'history/summary-history.jsonl'), /"flaky":1/);
});

test('Site - An INCOMPLETE scheduled main run measures coverage but appends no test history', () => {
  const { input, siteDir } = setup([record()]);

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'INCOMPLETE');
  assert.ok(existsSync(path.join(siteDir, 'coverage/coverage.json')));
  assert.ok(existsSync(path.join(siteDir, 'history/coverage-history.jsonl')));
  assert.equal(existsSync(path.join(siteDir, 'history/summary-history.jsonl')), false);
  assert.equal(existsSync(path.join(siteDir, 'history/history.jsonl')), false);
  assert.equal(existsSync(path.join(siteDir, 'latest')), false);
  assert.equal(existsSync(path.join(siteDir, 'badge')), false);
  assert.ok(read(siteDir, `${input.runFolder}/summary/index.html`).includes('Preflight did not run'));
});

test('Site - First run on an empty site works', () => {
  const { input, siteDir } = setup([preflight(), record()], { isScheduled: false });

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'GO');
  const summary = read(siteDir, `${input.runFolder}/summary/index.html`);
  assert.ok(!summary.includes('No history yet'), 'the trend shows this run');
  assert.ok(summary.includes('<td class="num">—</td>'));
  assert.equal(existsSync(path.join(siteDir, 'coverage')), false);
});

test('Site - Allure links and flaky titles skip retry entries', () => {
  const dir = path.join(makeTempDir(), 'allure');
  mkdirSync(path.join(dir, 'data', 'test-results'), { recursive: true });
  writeFileSync(path.join(dir, 'data', 'test-results', 'a.json'), JSON.stringify({ id: 'a', fullName: 'api/x.api.spec.ts › T', isRetry: true, flaky: true }));
  writeFileSync(path.join(dir, 'data', 'test-results', 'b.json'), JSON.stringify({ id: 'b', fullName: 'api/x.api.spec.ts › T', isRetry: false, flaky: true }));
  writeFileSync(path.join(dir, 'data', 'test-results', 'c.json'), '{broken');

  assert.deepEqual([...allureTestLinks(dir)], [['api/x.api.spec.ts › T', '#b']]);
  assert.deepEqual([...allureFlakyTitles(dir)], ['api/x.api.spec.ts › T']);
  assert.deepEqual([...allureTestLinks(path.join(dir, 'missing'))], []);
});
