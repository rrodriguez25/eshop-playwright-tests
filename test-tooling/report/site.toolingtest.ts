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
    labels: { areas: new Set(['@catalog', '@ordering', '@suite']), tags: new Set(['@catalog', '@ordering', '@suite']), catalogFiles: new Map(), moduleByPrefix: new Map([['CAT', 'catalog'], ['ORD', 'ordering']]), blobBase: 'https://github.com/o/r/blob/abc/' },
    scenarioRows: new Map([
      ['ORD-X', { module: 'ordering', kind: 'happy', source: 'business-rule' }],
      ['CAT-Y', { module: 'catalog', kind: 'edge', source: 'bug' }],
    ]),
    criticalFlows: [
      { id: 'ORD-X', module: 'ordering', name: 'Successful purchase', behaviour: 'A customer buys', risk: "Customers can't buy", tested: true },
      { id: 'CAT-Y', module: 'catalog', name: 'Stock handling', behaviour: 'Stock drops', risk: 'Stock is oversold', tested: true },
    ],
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
    bugs: {},
    ...overrides,
  };
  return { input, siteDir, historyPaths };
}

const read = (siteDir: string, file: string) => readFileSync(path.join(siteDir, file), 'utf8');

test("Site - Summary areas file a test under its claimed row's module", () => {
  const { input, siteDir } = setup([preflight(), record({ tags: ['@catalog', '@ordering'], claims: ['ORD-X'] })]);

  buildSite(input);

  assert.match(read(siteDir, 'history/summary-history.jsonl'), /"areas":\{"suite":\{"passed":1,"failed":0\},"ordering":\{"passed":1,"failed":0\}\}/);
});

test("Site - Summary filters list a test under every claimed row's module, kind and source", () => {
  const { input, siteDir } = setup([preflight(), record({ tags: ['@ordering', '@catalog'], claims: ['ORD-X', 'CAT-Y', 'GONE-Z'] })]);

  buildSite(input);

  // GONE-Z is in no catalog: it adds nothing. A test that claims nothing keeps its area only.
  const html = read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html');
  assert.match(html, /<tr data-modules=" ordering catalog " data-kinds=" happy edge " data-sources=" business-rule bug " /);
  assert.match(html, /<tr data-modules=" suite " data-kinds="  " data-sources="  " /);
});

test('Site - The Tag list filters on every registered tag a test has, area tags included, never a row id claims() adds as a tag', () => {
  const tags = new Set(['@catalog', '@ordering', '@suite', '@critical', '@smoke']);
  const { input, siteDir } = setup([preflight(), record({ tags: ['@ordering', '@critical', '@ORD-X'], claims: ['ORD-X'] })], {
    labels: { areas: new Set(['@catalog', '@ordering', '@suite']), tags, catalogFiles: new Map(), moduleByPrefix: new Map([['ORD', 'ordering']]), blobBase: 'https://github.com/o/r/blob/abc/' },
  });

  buildSite(input);

  const html = read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html');
  assert.match(html, /<tr data-modules=" ordering " [^>]*data-tags=" @ordering @critical " /);
  assert.deepEqual([...html.matchAll(/<input type="checkbox" data-tag value="([^"]+)"/g)].map((m) => m[1]), ['@critical', '@ordering', '@suite'], 'only tags some test has (the preflight test is @suite), never @ORD-X');
});

test('Site - A complete main run writes the critical-flows badge and card from its @critical tests; a branch run writes no badge', () => {
  const tests = () => [preflight(), record({ tags: ['@ordering', '@critical'], claims: ['ORD-X'] }), record({ tags: ['@catalog', '@critical'], claims: ['CAT-Y'], outcome: 'unexpected', status: 'failed' })];
  const main = setup(tests());

  buildSite(main.input);

  assert.ok(read(main.siteDir, 'badge/critical-flows.svg').includes('1/2 passing'));
  const summary = read(main.siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html');
  assert.ok(summary.includes('<h2>Critical business paths</h2>'));
  assert.match(summary, /<tr data-flow="CAT-Y">[\s\S]*?<span class="pill blocked">Failing<\/span>/);

  const branch = setup(tests(), { isMain: false });
  buildSite(branch.input);
  assert.equal(existsSync(path.join(branch.siteDir, 'badge/critical-flows.svg')), false);
});

test('Site - A complete main run writes summary, history, latest and badge', () => {
  const { input, siteDir } = setup([preflight(), record(), record({ outcome: 'unexpected', status: 'failed', evidence: { screenshot: '0-screenshot.png' } })]);

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'BLOCKED');
  assert.ok(read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html').includes('Blocked · 66.6% health'));
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-1-1/summary/evidence/0-screenshot.png')));
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-1-1/allure/index.html')));
  assert.ok(existsSync(path.join(siteDir, 'latest/summary/index.html')));
  assert.ok(read(siteDir, 'badge/readiness.svg').includes('blocked · 66.6% health'));
  const history = read(siteDir, 'history/summary-history.jsonl').trim().split('\n');
  assert.equal(history.length, 1);
  assert.match(history[0] ?? '', /"verdict":"BLOCKED","health":0\.666/);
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

test('Site - A complete main run rebuilds the Regression runs page, linking summaries whose folder exists', () => {
  const { input, siteDir } = setup([preflight(), record()], { now: new Date('2026-12-14T12:00:00Z') });
  mkdirSync(path.join(siteDir, 'history'), { recursive: true });
  const old = {
    runId: '7', runUrl: 'https://github.com/o/r/actions/runs/7', date: '2026-12-10T09:05:00Z', commit: 'c7', verdict: 'READY', health: 1,
    counts: { total: 2, passed: 2, failed: 0, knownBugs: 0, flaky: 0, skipped: 0 }, durationMs: 1, flakyTests: [], areas: {},
    runFolder: 'runs/2026-12-10-regression-7-1',
  };
  writeFileSync(path.join(siteDir, 'history', 'summary-history.jsonl'), `${JSON.stringify(old)}\n`);

  buildSite(input);

  const page = read(siteDir, 'regressions/index.html');
  assert.equal(page.match(/<tr data-run="/g)?.length, 2);
  assert.ok(page.includes(`href="../${input.runFolder}/summary/"`), 'this run is linked');
  assert.ok(!page.includes('runs/2026-12-10-regression-7-1'), 'a pruned run has no summary link');
  assert.match(read(siteDir, 'history/summary-history.jsonl'), new RegExp(`"runFolder":"${input.runFolder}"`));
});

test('Site - The Regression runs page drops the summary link of a run the publish prunes, by KEEP_DAYS', () => {
  const { input, siteDir } = setup([preflight(), record()], { now: new Date('2026-12-14T12:00:00Z'), env: { KEEP_DAYS: '3' } });
  mkdirSync(path.join(siteDir, 'history'), { recursive: true });
  const run = (day: string) => ({
    runId: day, runUrl: `https://github.com/o/r/actions/runs/${day}`, date: `2026-12-${day}T09:05:00Z`, commit: 'c', verdict: 'READY', health: 1,
    counts: { total: 2, passed: 2, failed: 0, knownBugs: 0, flaky: 0, skipped: 0 }, durationMs: 1, flakyTests: [], areas: {},
    runFolder: `runs/2026-12-${day}-regression-${day}-1`,
  });
  writeFileSync(path.join(siteDir, 'history', 'summary-history.jsonl'), `${JSON.stringify(run('10'))}\n${JSON.stringify(run('11'))}\n`);
  for (const day of ['10', '11']) mkdirSync(path.join(siteDir, `runs/2026-12-${day}-regression-${day}-1`, 'summary'), { recursive: true });

  buildSite(input);

  const page = read(siteDir, 'regressions/index.html');
  assert.ok(!page.includes('runs/2026-12-10-regression-10-1'), 'older than the 3-day cutoff: the publish deletes it');
  assert.ok(page.includes('href="../runs/2026-12-11-regression-11-1/summary/"'), 'on the cutoff day: kept');
  assert.ok(page.includes('stays published for 3 days'));
});

test('Site - Summary links each test to its page in the Allure report', () => {
  const failing = record({ outcome: 'unexpected', status: 'failed' });
  const { input, siteDir } = setup([preflight(), failing]);

  buildSite(input);

  assert.ok(read(siteDir, 'runs/2026-12-14-regression-1-1/summary/index.html').includes('href="../allure/#id1"'));
});

test('Site - Only a Regression on main links Coverage Metrics and Regression runs', () => {
  const runs: [string, Partial<SiteInput>, boolean][] = [
    ['main', {}, true],
    ['branch', { isMain: false, isScheduled: false }, false],
    ['scoped', { isMain: false, isScheduled: false, isScoped: true }, false],
    ['seeded, even on main', { isSeeded: true }, false],
  ];
  for (const [name, overrides, tabs] of runs) {
    const { input, siteDir } = setup([preflight(), record()], overrides);
    buildSite(input);
    const summary = read(siteDir, `${input.runFolder}/summary/index.html`);
    assert.equal(summary.includes('>Coverage Metrics</a>'), tabs, `${name}: Coverage Metrics tab`);
    assert.equal(summary.includes('>Regression runs</a>'), tabs, `${name}: Regression runs tab`);
  }
});

test('Site - A Regression on main writes the Bugs page with the drift from ESHOP_MAIN_AHEAD', () => {
  const { input, siteDir } = setup([preflight(), record()], {
    bugs: { 'issue-2026-12-01-00001': { title: 'Price filter ignores price', priority: 'high', status: 'open', found: 'writing' } },
    env: { GITHUB_RUN_ID: '1', GITHUB_SHA: 'abc', ESHOP_REF: 'ab10e4c68fd26369578ebfb3fd1ccf3b867d0444', ESHOP_MAIN_AHEAD: '5' },
  });

  const outcome = buildSite(input);

  const page = read(siteDir, 'bugs/index.html');
  assert.ok(outcome.written.includes('bugs/index.html'));
  assert.match(page, /Price filter ignores price/);
  assert.match(page, /5 commits ahead/);
});

test('Site - A branch, Scoped or seeded run writes no Bugs page', () => {
  const runs: [string, Partial<SiteInput>][] = [
    ['branch', { isMain: false, isScheduled: false }],
    ['scoped', { isMain: false, isScheduled: false, isScoped: true }],
    ['seeded, even on main', { isSeeded: true }],
  ];
  for (const [name, overrides] of runs) {
    const { input, siteDir } = setup([preflight(), record()], overrides);
    buildSite(input);
    assert.equal(existsSync(path.join(siteDir, 'bugs', 'index.html')), false, name);
  }
});

test('Site - A branch run writes only its run folder', () => {
  const { input, siteDir } = setup([preflight(), record()], { isMain: false, runFolder: 'runs/2026-12-14-regression-feat-x-2-1' });

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'READY');
  assert.ok(existsSync(path.join(siteDir, 'runs/2026-12-14-regression-feat-x-2-1/summary/index.html')));
  for (const folder of ['history', 'latest', 'badge', 'coverage', 'regressions']) {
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

test('Site - A seeded-faults run reads no Allure history and says so', () => {
  const { input, siteDir, historyPaths } = setup([preflight(), record()], { isMain: false, isScheduled: false, isSeeded: true });
  mkdirSync(path.join(siteDir, 'history'), { recursive: true });
  writeFileSync(path.join(siteDir, 'history', 'history.jsonl'), '{"main":1}\n');

  buildSite(input);

  const received = historyPaths[0] ?? '';
  assert.ok(!path.resolve(received).startsWith(path.resolve(siteDir, 'history')), received);
  assert.equal(readFileSync(received, 'utf8'), '{"allure":"run"}\n', 'none of main\'s history was handed to Allure');
  assert.equal(read(siteDir, 'history/history.jsonl'), '{"main":1}\n');
  assert.ok(read(siteDir, `${input.runFolder}/summary/index.html`).includes('Seeded faults run: no history, so nothing is marked flaky'));
});

test('Site - Allure-flaky failures are categorised Flaky and still block', () => {
  const wobbly = record({ title: 'Catalog › Catalog - Wobbly', outcome: 'unexpected', status: 'failed' });
  const tests = [preflight(), ...Array.from({ length: 7 }, () => record()), wobbly];
  const { input, siteDir } = setup(tests, {}, [wobbly.title]);

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.health, 8 / 9);
  assert.equal(outcome.verdict.kind, 'BLOCKED');
  assert.match(read(siteDir, `${input.runFolder}/summary/index.html`), /<tr [^>]*data-category="flaky" hidden>[\s\S]*?Catalog - Wobbly/);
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

test('Site - An INCOMPLETE main run is listed on the Regression runs page with its reasons, beside the complete runs', () => {
  const complete = setup([preflight(), record()], { isScheduled: false });
  buildSite(complete.input);
  const { input } = setup([record()], { siteDir: complete.siteDir, runFolder: 'runs/2026-12-15-regression-2-1', env: { GITHUB_RUN_ID: '2', GITHUB_SHA: 'def' }, isScheduled: false });
  const siteDir = complete.siteDir;

  buildSite(input);

  assert.match(read(siteDir, 'history/incomplete-runs.jsonl'), /"runId":"2".*"reasons":\["Preflight did not run"\].*"runFolder":"runs\/2026-12-15-regression-2-1"/);
  assert.equal(read(siteDir, 'history/summary-history.jsonl').trim().split('\n').length, 1, 'the trend keeps the complete run only');
  const page = read(siteDir, 'regressions/index.html');
  assert.match(page, /<tr data-run="2">[\s\S]*?<span class="pill incomplete">Incomplete<\/span><div class="muted small">Preflight did not run<\/div>/);
  assert.match(page, /<tr data-run="1">/);
});

test('Site - An INCOMPLETE run off main, scoped or seeded is not listed', () => {
  for (const overrides of [{ isMain: false }, { isScoped: true }, { isSeeded: true }]) {
    const { input, siteDir } = setup([record()], overrides);

    buildSite(input);

    assert.equal(existsSync(path.join(siteDir, 'history/incomplete-runs.jsonl')), false, JSON.stringify(overrides));
    assert.equal(existsSync(path.join(siteDir, 'regressions')), false, JSON.stringify(overrides));
  }
});

test('Site - First run on an empty site works', () => {
  const { input, siteDir } = setup([preflight(), record()], { isScheduled: false });

  const outcome = buildSite(input);

  assert.equal(outcome.verdict.kind, 'READY');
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
