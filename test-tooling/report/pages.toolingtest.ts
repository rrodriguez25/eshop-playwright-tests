import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderBadge, renderCriticalBadge } from './badge';
import type { FlowResult } from './critical';
import type { CoverageReport, ModuleCoverage } from './coverage';
import type { CoverageHistoryEntry, SummaryHistoryEntry } from './history';
import { collectMetadata, toolVersions, type RunMetadata } from './metadata';
import { makeTempDir } from '../test-support';
import { renderCoveragePage } from './coverage-page';
import { renderSummaryPage, type SummaryPageInput, type SummaryTest } from './summary-page';
import type { RunCounts, Verdict } from './verdict';

const METADATA: RunMetadata = {
  title: 'Regression on main', environment: 'Local', startedAt: '2026-12-14T04:00:00Z', branch: 'main', eshopRepository: 'dotnet/eShop', eshopRef: 'abc', suiteCommit: 'def',
  runnerOs: 'Linux', node: 'v26.0.0', playwright: '1.65.1', chromium: '159.0', shards: 2, runUrl: 'https://github.com/o/r/actions/runs/1',
};

let line = 0;
function summaryTest(overrides: Partial<SummaryTest> = {}): SummaryTest {
  line += 1;
  return {
    title: `Catalog - Test ${line}`, file: 'tests/api/catalog.api.spec.ts', line, project: 'api', tags: ['@catalog'],
    claims: [], outcome: 'expected', status: 'passed', retries: 0, durationMs: 1000 + line, knownBug: null, error: null,
    steps: [], evidence: {}, area: 'catalog', category: null, allureLink: `https://site/allure/#${line}`,
    modules: [overrides.area ?? 'catalog'], kinds: [], sources: [], registeredTags: [], ...overrides,
  };
}

const COUNTS: RunCounts = { total: 4, passed: 2, failed: 1, knownBugs: 1, flaky: 0, skipped: 0 };

function input(overrides: Partial<SummaryPageInput> = {}): SummaryPageInput {
  return {
    metadata: METADATA,
    verdict: { kind: 'READY', health: 0.95, newFailures: 0, needsReview: [] },
    counts: COUNTS,
    durationMs: 3_725_000,
    workers: 5,
    tests: [summaryTest()],
    trend: [],
    trendNote: null,
    coverage: null,
    critical: null,
    links: {
      allure: 'https://site/runs/1/allure/', playwright: 'https://site/runs/1/playwright/', coverage: 'https://site/coverage/', regressions: 'https://site/regressions/', bugs: 'https://site/bugs/',
      evidenceBase: 'evidence/', siteUrl: 'https://site/runs/1/',
    },
    ...overrides,
  };
}

const ratio = (covered: number, total: number) => ({ covered, total });
function moduleCoverage(id: string, name: string, covered: number, total: number, status: ModuleCoverage['status']): ModuleCoverage {
  return {
    id, name, screens: ratio(1, 2), endpoints: ratio(1, 1), scenarios: ratio(covered, total), ui: ratio(covered, total), api: ratio(0, 0),
    rows: ratio(covered, total), status,
    screenItems: [
      { id: `webapp:/${id}`, covered: true, rows: [`${id.toUpperCase()}-UI-X`], tests: ['tests/ui/a.ui.spec.ts:3 A › B'] },
      { id: `webapp:/${id}/other`, covered: false, rows: [], tests: [] },
    ],
    endpointItems: [{ id: `GET /api/${id}`, covered: true, rows: [`${id.toUpperCase()}-READ-X`], tests: [] }],
  };
}
const COVERAGE: CoverageReport = {
  measuredAt: '2026-12-13T04:10:00Z', commit: 'abc1234',
  totals: { screens: ratio(2, 4), endpoints: ratio(2, 2), scenarios: ratio(9, 12), ui: ratio(9, 12), api: ratio(0, 0), rows: ratio(9, 12), status: 'moderate' },
  modules: [
    moduleCoverage('catalog', 'Catalog', 9, 10, 'high'),
    moduleCoverage('basket', 'Basket', 0, 2, 'low'),
    { ...moduleCoverage('webhooks', 'Webhooks', 0, 0, 'none'), screenItems: [], endpointItems: [] },
  ],
};

test('Coverage page - Modules are ordered by scenario coverage, highest first, no catalog last; By module keeps its order', () => {
  const report = { ...COVERAGE, modules: [
    { ...moduleCoverage('webhooks', 'Webhooks', 0, 0, 'none'), screenItems: [], endpointItems: [] },
    moduleCoverage('basket', 'Basket', 1, 4, 'low'),
    moduleCoverage('catalog', 'Catalog', 9, 10, 'high'),
    moduleCoverage('ordering', 'Ordering', 3, 5, 'moderate'),
  ] };
  const html = renderCoveragePage(report, [], LINKS);
  const table = html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0] ?? '';
  const details = html.slice(html.indexOf('<details>'));

  assert.deepEqual([...table.matchAll(/<tr><td>(\w+)<\/td>/g)].map((m) => m[1]), ['Catalog', 'Ordering', 'Basket', 'Webhooks']);
  assert.deepEqual([...details.matchAll(/<summary><b>(\w+)<\/b>/g)].map((m) => m[1]), ['Webhooks', 'Basket', 'Catalog', 'Ordering']);
});

test('Summary page - Test titles and errors are escaped', () => {
  const html = renderSummaryPage(input({
    tests: [summaryTest({ title: 'Catalog - <b>x</b> & "y"', outcome: 'unexpected', status: 'failed', category: 'not-triaged', error: 'boom <script>alert(1)</script>' })],
  }));

  assert.ok(html.includes('Catalog - &lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;'));
  assert.ok(html.includes('&lt;script&gt;alert(1)'));
  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(!html.includes('<script>alert'));
});

test('Summary page - Banner shows readiness and health, or INCOMPLETE with its reasons', () => {
  const ready = renderSummaryPage(input({ verdict: { kind: 'READY', health: 0.955, newFailures: 0, needsReview: [] } }));
  const blocked = renderSummaryPage(input({ verdict: { kind: 'BLOCKED', health: 0.8996, newFailures: 3, needsReview: [] } }));
  const one = renderSummaryPage(input({ verdict: { kind: 'BLOCKED', health: 0.99, newFailures: 1, needsReview: [] } }));
  const incomplete = renderSummaryPage(input({ verdict: { kind: 'INCOMPLETE', health: 0.97, reasons: ['Preflight did not run', '1 of 2 shard(s) produced no results'], needsReview: [] } }));

  assert.match(ready, /class="banner ready"><div class="verdict">Ready · 95\.5% health<\/div><div>No new failures<\/div><\/div>/);
  assert.match(blocked, /class="banner blocked"><div class="verdict">Blocked · 89\.9% health<\/div><div>3 new failures<\/div><\/div>/);
  assert.match(one, /<div>1 new failure<\/div>/);
  assert.match(incomplete, /class="banner incomplete"><div class="verdict">INCOMPLETE<\/div><div>No verdict: the run didn&#39;t test everything<\/div>/);
  assert.ok(incomplete.includes('<li>Preflight did not run</li>'));
  assert.ok(incomplete.includes('<li>1 of 2 shard(s) produced no results</li>'));
  for (const html of [ready, blocked]) {
    assert.ok(!/\bGO\b|NO-GO|threshold|Ready to release/.test(html));
  }
});

test('Summary page - Looks-fixed bugs are listed for review', () => {
  const listed = renderSummaryPage(input({ verdict: { kind: 'READY', health: 1, newFailures: 0, needsReview: ['issue-2026-11-25-49350'] } }));
  const none = renderSummaryPage(input());

  assert.match(listed, /Looks fixed, needs review[\s\S]*?issue-2026-11-25-49350/);
  assert.ok(!none.includes('Looks fixed, needs review'));
});

test('Summary page - Theme toggle switches light and dark and remembers the choice', () => {
  for (const html of [renderSummaryPage(input()), renderCoveragePage(null, [], { summary: 'x', regressions: 'y' })]) {
    assert.match(html, /<button type="button" id="theme-toggle"[^>]*>/);
    assert.match(html, /:root\[data-theme="dark"\]\{[^}]*--surface:#191919/);
    assert.match(html, /@media \(prefers-color-scheme: dark\)\{:root:not\(\[data-theme="light"\]\)\{[^}]*--surface:#191919/);
    assert.ok(html.includes("localStorage.getItem('report-theme')"));
    // Set in <head>, before the body paints, so a dark page never flashes light.
    assert.ok(html.indexOf("localStorage.getItem('report-theme')") < html.indexOf('<body>'));
  }
});

test('Summary page - Charts take their colours from the theme', () => {
  const html = renderSummaryPage(input({ counts: COUNTS }));

  assert.ok(html.includes('stroke:var(--pass)'));
  assert.ok(!/(fill|stroke)="#[0-9a-f]{6}"/i.test(html), 'no fixed colour in an SVG attribute');
});

test('Summary page - KPIs show counts and the total duration', () => {
  const html = renderSummaryPage(input());

  assert.match(html, /<div class="n">4<\/div><div class="l">Total<\/div>/);
  assert.match(html, /<div class="n">1<\/div><div class="l">Known bugs<\/div>/);
  assert.ok(html.includes('1h 2m 5s'));
});

test('Summary page - Count tiles are Total, Passed, Failed, Known bugs, Skipped, Total duration', () => {
  const html = renderSummaryPage(input({ counts: { total: 9, passed: 4, failed: 3, knownBugs: 1, flaky: 2, skipped: 1 } }));
  const tiles = html.match(/<section class="kpis">[\s\S]*?<\/section>/)?.[0] ?? '';

  assert.deepEqual([...tiles.matchAll(/<div class="l">([^<]*)<\/div>/g)].map((m) => m[1]), ['Total', 'Passed', 'Failed', 'Known bugs', 'Skipped', 'Total duration']);
  assert.match(tiles, /<div class="n">1<\/div><div class="l">Skipped<\/div>/);
  assert.match(tiles, /<div class="n">3<\/div><div class="l">Failed<\/div><div class="sub">2 flaky<\/div>/);
  assert.ok(!renderSummaryPage(input()).includes('flaky</div>'), 'no flaky line at 0');
});

test('Summary page - The donut stays titled Results, and the trend and hotspots show health', () => {
  const html = renderSummaryPage(input());

  assert.match(html, /<h2>Results<\/h2>/);
  assert.match(html, /<h2>Health, last 20 runs<\/h2>/);
  assert.match(html, /<h2>Hotspots<\/h2><table><thead><tr><th>Area<\/th><th class="num">Health<\/th>/);
  assert.match(html, /<th class="num">Scenarios covered<\/th>/);
  assert.ok(!html.includes('Rows covered'));
});

test('Summary page - Workers sit right below Shards, per shard when there are several', () => {
  const labels = (html: string) => [...html.matchAll(/<span>([^:<]+): <b>/g)].map((m) => m[1]);
  const html = renderSummaryPage(input());

  const order = labels(html);
  assert.equal(order.indexOf('Workers') - order.indexOf('Shards'), 3, 'three per row: the next row, same column');
  assert.ok(html.includes('<span>Workers: <b>5 per shard</b></span>'));
  assert.ok(renderSummaryPage(input({ metadata: { ...METADATA, shards: 1 } })).includes('<span>Workers: <b>5</b></span>'));
  assert.ok(renderSummaryPage(input({ workers: null })).includes('<span>Workers: <b>—</b></span>'));
});

test('Summary page - The Tests table has a search, a module filter and sortable columns', () => {
  const html = renderSummaryPage(input({
    tests: [summaryTest({ title: 'Basket - Adds <one>', area: 'basket', claims: ['BSK-ADD'], durationMs: 2500 }), summaryTest({ title: 'Catalog - Lists', area: 'catalog' })],
    coverage: COVERAGE,
  }));

  assert.match(html, /<input type="search" data-search placeholder="Search tests, files or rows" aria-label="Search tests">/);
  assert.match(html, /<select data-list="modules" aria-label="Module"><option value="">All modules<\/option><option value="basket">Basket<\/option><option value="catalog">Catalog<\/option><\/select>/);
  for (const [key, label] of [['title', 'Test'], ['module', 'Module'], ['category', 'Category'], ['time', 'Time']]) {
    assert.match(html, new RegExp(`<th[^>]*aria-sort="none"[^>]*><button type="button" data-sort="${key}">${label}</button></th>`), key);
  }
  assert.match(html, /<tr data-modules=" basket " data-kinds="  " data-sources="  " data-tags="  " data-time="2500" data-text="basket - adds &lt;one&gt; tests\/api\/catalog\.api\.spec\.ts bsk-add" data-category=/);
  assert.match(html, /<span data-count[^>]*>Showing 0 of 2<\/span>/, 'the Failed tab starts shown: no failures here');
  assert.match(html, /<script>[\s\S]*data-sort[\s\S]*data-search[\s\S]*<\/script>/);
});

test('Summary page - Module, kind and source lists offer every value of the tests\' claimed rows, in catalog order', () => {
  const html = renderSummaryPage(input({
    tests: [
      summaryTest({ title: 'Webhooks - Paid', area: 'webhooks', modules: ['webhooks', 'ordering'], kinds: ['happy', 'edge'], sources: ['business-rule', 'bug'] }),
      summaryTest({ title: 'Catalog - Lists', area: 'catalog', kinds: ['error'], sources: ['screen'] }),
    ],
    coverage: COVERAGE,
  }));

  assert.match(html, /<select data-list="modules" aria-label="Module"><option value="">All modules<\/option><option value="catalog">Catalog<\/option><option value="ordering">Ordering<\/option><option value="webhooks">Webhooks<\/option><\/select>/);
  assert.match(html, /<select data-list="kinds" aria-label="Scenario kind"><option value="">All scenario kinds<\/option><option value="happy">Happy<\/option><option value="error">Error<\/option><option value="edge">Edge<\/option><\/select>/);
  assert.match(html, /<select data-list="sources" aria-label="Scenario source"><option value="">All scenario sources<\/option><option value="screen">Screen<\/option><option value="business-rule">Business rule<\/option><option value="bug">Bug<\/option><\/select>/);
  assert.match(html, /<tr data-modules=" webhooks ordering " data-kinds=" happy edge " data-sources=" business-rule bug " /, 'each value of each claimed row, so any one matches');
});

test('Summary page - A run off main has no Coverage Metrics or Regression runs tab', () => {
  const html = renderSummaryPage(input({ links: { ...input().links, coverage: null, regressions: null, bugs: null } }));

  assert.ok(!html.includes('>Coverage Metrics</a>'));
  assert.ok(!html.includes('>Regression runs</a>'));
  assert.ok(!html.includes('>Bugs</a>'));
  assert.ok(html.includes('aria-current="page">Run summary</a>'));
});

test('Summary page - Tabs include Regression runs', () => {
  assert.ok(renderSummaryPage(input()).includes('<a href="https://site/regressions/">Regression runs</a>'));
  assert.ok(renderCoveragePage(COVERAGE, [], LINKS).includes('<a href="https://site/regressions/">Regression runs</a>'));
});

test('Summary page - Tabs include Bugs, on a run on main', () => {
  assert.ok(renderSummaryPage(input()).includes('<a href="https://site/bugs/">Bugs</a>'));
});

test('Summary page - Failed tab is the default and lists not-triaged tests only', () => {
  const html = renderSummaryPage(input({
    tests: [
      summaryTest({ title: 'Catalog - Broken', outcome: 'unexpected', status: 'failed', category: 'not-triaged' }),
      summaryTest({ title: 'Catalog - Bugged', outcome: 'expected', status: 'failed', category: 'known-bug', knownBug: { bugId: 'issue-2026-11-25-49350', outcome: 'present' } }),
      summaryTest({ title: 'Catalog - Fine' }),
    ],
  }));

  assert.match(html, /<button[^>]*data-filter="not-triaged"[^>]*aria-pressed="true"/);
  assert.match(html, /<button[^>]*data-filter="all"[^>]*aria-pressed="false"/);
  assert.match(html, /<tr [^>]*data-category="not-triaged">[\s\S]*?Catalog - Broken/);
  assert.match(html, /<tr [^>]*data-category="known-bug" hidden>[\s\S]*?Catalog - Bugged/);
  assert.match(html, /<tr [^>]*data-category="passed" hidden>[\s\S]*?Catalog - Fine/);
  assert.ok(html.includes('issue-2026-11-25-49350'));
});

test('Summary page - Empty history and missing coverage render placeholders', () => {
  const html = renderSummaryPage(input({ tests: [summaryTest(), summaryTest({ area: 'suite', project: 'preflight', tags: ['@suite'] })] }));

  assert.ok(html.includes('No history yet'));
  assert.match(html, /<td>Catalog<\/td>[\s\S]*?<td class="num">—<\/td>/);
  assert.match(html, /<td>Suite<\/td>/);
});

test('Summary page - Trend note shows above the trend, and hotspots show scenarios covered', () => {
  const entry: SummaryHistoryEntry = {
    runId: '9', runUrl: 'u', date: '2026-12-13T04:00:00Z', commit: 'c', verdict: 'BLOCKED', health: 0.8,
    counts: COUNTS, durationMs: 1, flakyTests: ['Catalog - Wobbly'], areas: {},
  };
  const html = renderSummaryPage(input({ trend: [entry, { ...entry, runId: '10', flakyTests: ['Catalog - Wobbly'], verdict: 'READY', health: 0.955 }], trendNote: "main's trend; this run is not in it", coverage: COVERAGE }));
  const trend = html.match(/<h2>Health, last 20 runs<\/h2>[\s\S]*?<\/section>/)?.[0] ?? '';

  assert.ok(!trend.includes('stroke-dasharray') && !trend.includes('90%'), 'no threshold line');
  assert.match(trend, /<title>2026-12-13: Ready 95\.5% health \(4 tests\)<\/title>/);
  assert.match(trend, /<title>2026-12-13: Blocked 80% health \(4 tests\)<\/title>/);
  assert.match(trend, /<\/i>Ready<\/span><span><i[^>]*><\/i>Blocked<\/span>/);

  assert.ok(html.includes('main&#39;s trend; this run is not in it'));
  assert.ok(!html.includes('No history yet'));
  assert.match(html, /<td>Catalog<\/td>[\s\S]*?<td class="num">9 \/ 10<\/td>/);
  assert.match(html, /Catalog - Wobbly[\s\S]*?2 runs/);
});

test('Summary page - Evidence links: screenshot under evidenceBase, trace through the trace viewer', () => {
  const html = renderSummaryPage(input({
    tests: [summaryTest({
      outcome: 'unexpected', status: 'failed', category: 'not-triaged',
      evidence: { screenshot: '12-screenshot.png', trace: '12-trace.zip' },
    })],
  }));

  assert.ok(html.includes('<img src="evidence/12-screenshot.png"'));
  assert.ok(html.includes(`href="https://trace.playwright.dev/?trace=${encodeURIComponent('https://site/runs/1/evidence/12-trace.zip')}"`));
});

test('Summary page - Tabs link the coverage page and both reports', () => {
  const html = renderSummaryPage(input());

  assert.match(html, /<a href="https:\/\/site\/coverage\/">Coverage Metrics<\/a>/);
  assert.match(html, /<a href="https:\/\/site\/runs\/1\/allure\/" target="_blank" rel="noopener">Full Allure report ↗<\/a>/);
  assert.match(html, /<a href="https:\/\/site\/runs\/1\/playwright\/" target="_blank" rel="noopener">Playwright report ↗<\/a>/);
  assert.match(html, /aria-current="page">Run summary</);
});

test('Coverage page - The description has one line per point', () => {
  const html = renderCoveragePage(COVERAGE, [], { summary: 'https://site/latest/', regressions: 'https://site/regressions/' });

  assert.match(html, /<ul class="notes muted small"><li>Measured 2026-12-13 at abc1234\.<\/li>\s*<li>A screen or endpoint is reached when a covered scenario row names it\.<\/li>\s*<li>Scenarios count the tests the catalog owes\.<\/li>\s*<li>High: 80% and over · Moderate: 50–79% · Low: under 50%\.<\/li><\/ul>/);
});

test('Coverage page - Module cells show covered of total and the percent', () => {
  const html = renderCoveragePage(COVERAGE, [], { summary: 'https://site/latest/', regressions: 'https://site/regressions/' });
  const catalog = html.match(/<tr><td>Catalog<\/td>[\s\S]*?<\/tr>/)?.[0] ?? '';

  assert.match(catalog, /<td class="num">1\/2 <span class="muted">50%<\/span><\/td>/, 'screens');
  assert.match(catalog, /<td class="num">1\/1 <span class="muted">100%<\/span><\/td>/, 'endpoints');
  assert.match(catalog, /<td class="num">9\/10 <span class="muted">90%<\/span><\/td>/, 'scenarios');
  assert.match(html, /<tr><td>Webhooks<\/td>[\s\S]*?<td class="num">—<\/td>/, 'nothing owed shows a dash');
});

test('Coverage page - Null report renders the not-measured message', () => {
  const html = renderCoveragePage(null, [], { summary: 'https://site/latest/', regressions: 'https://site/regressions/' });

  assert.ok(html.includes('Coverage not measured yet: the daily scheduled Regression on main measures it.'));
});

test('Coverage page - Status pills and per-module lists', () => {
  const html = renderCoveragePage(COVERAGE, [
    { date: '2026-12-12T04:10:00Z', commit: 'a', screens: 0.4, endpoints: 1, scenarios: 0.7, ui: 0.7, api: null },
    { date: '2026-12-13T04:10:00Z', commit: 'b', screens: 0.5, endpoints: 1, scenarios: 0.75, ui: 0.75, api: null },
  ], { summary: 'https://site/latest/', regressions: 'https://site/regressions/' });

  assert.ok(html.includes('Measured 2026-12-13 at abc1234'));
  assert.match(html, /<span class="pill high">High<\/span>/);
  assert.match(html, /<span class="pill low">Low<\/span>/);
  assert.match(html, /<span class="pill none">No catalog<\/span>/);
  assert.match(html, /<details>[\s\S]*?webapp:\/catalog\/other[\s\S]*?not covered/);
  assert.ok(html.includes('CATALOG-UI-X'));
  assert.ok(html.includes('<svg'));
  assert.match(html, /<a href="https:\/\/site\/latest\/">Run summary<\/a>/);
});

test('Badge - Shows readiness and the floored health, INCOMPLETE is never produced', () => {
  const ready = renderBadge({ kind: 'READY', health: 0.955, newFailures: 0, needsReview: [] });
  const blocked = renderBadge({ kind: 'BLOCKED', health: 0.8996, newFailures: 2, needsReview: [] });
  const incomplete: Verdict = { kind: 'INCOMPLETE', health: 1, reasons: ['Preflight did not run'], needsReview: [] };

  assert.ok(ready.includes('>regression<') && ready.includes('ready · 95.5% health') && ready.includes('#2e7d32'));
  assert.ok(blocked.includes('blocked · 89.9% health') && blocked.includes('#c62828'));
  assert.ok(!ready.includes('release readiness'));
  assert.throws(() => renderBadge(incomplete), /INCOMPLETE/);
});

test('Badge - Critical flows shows flows passed of all, green only when every one passed', () => {
  const flow = (id: string, status: FlowResult['status']): FlowResult => ({ id, module: 'ordering', name: id, behaviour: 'b', risk: 'r', status, tests: [] });
  const all = renderCriticalBadge({ passing: 2, flows: [flow('A', 'passing'), flow('B', 'passing')] });
  const one = renderCriticalBadge({ passing: 1, flows: [flow('A', 'passing'), flow('B', 'known-bug')] });

  assert.ok(all.includes('>critical flows<') && all.includes('2/2 passed') && all.includes('#2e7d32'));
  assert.ok(one.includes('1/2 passed') && one.includes('#c62828'), 'a known bug is a risk the run did not clear');
});

test('Metadata - Environment comes from TEST_ENVIRONMENT, Local when unset', () => {
  const versions = { playwright: '1', chromium: '1' };

  assert.equal(collectMetadata({}, '2026-12-14T04:00:00Z', versions).environment, 'Local');
  assert.equal(collectMetadata({ TEST_ENVIRONMENT: 'QA' }, '2026-12-14T04:00:00Z', versions).environment, 'QA');
});

test('Summary page - Run details are three per row, Environment first, eShop short and linked', () => {
  const html = renderSummaryPage(input({ metadata: { ...METADATA, environment: 'Local', eshopRef: 'ab10e4c68fd26369578ebfb3fd1ccf3b867d0444' } }));

  assert.match(html, /\.meta\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(html, /<div class="meta"><span>Environment: <b>Local<\/b><\/span>/);
  assert.ok(html.includes('eShop: <b><a href="https://github.com/dotnet/eShop/commit/ab10e4c68fd26369578ebfb3fd1ccf3b867d0444">ab10e4c</a></b>'));
});

test('Summary page - The eShop commit links to the repository the run tested', () => {
  const html = renderSummaryPage(input({ metadata: { ...METADATA, eshopRepository: 'rrodriguez25/eShop', eshopRef: 'ab10e4c68fd26369578ebfb3fd1ccf3b867d0444' } }));

  assert.ok(html.includes('<a href="https://github.com/rrodriguez25/eShop/commit/ab10e4c68fd26369578ebfb3fd1ccf3b867d0444">ab10e4c</a>'));
});

test('Metadata - A seeded-faults run is titled so', () => {
  const versions = { playwright: '1', chromium: '1' };

  assert.equal(collectMetadata({ SEEDED_FAULTS: 'true', GITHUB_REF_NAME: 'feat/x' }, '2026-12-14T04:00:00Z', versions).title,
    'Regression with seeded faults on feat/x');
});

test('Metadata - A seeded-faults run names the seeded eShop commit it tested', () => {
  const versions = { playwright: '1', chromium: '1' };
  const env = { ESHOP_REF: 'clean-sha', ESHOP_SEEDED_REF: 'seeded-sha' };

  assert.equal(collectMetadata({ ...env, SEEDED_FAULTS: 'true' }, '2026-12-14T04:00:00Z', versions).eshopRef, 'seeded-sha');
  assert.equal(collectMetadata({ ...env, SEEDED_FAULTS: 'false' }, '2026-12-14T04:00:00Z', versions).eshopRef, 'clean-sha');
});

test('Metadata - The tested eShop repository comes from ESHOP_REPOSITORY, dotnet/eShop when unset', () => {
  const versions = { playwright: '1', chromium: '1' };

  assert.equal(collectMetadata({ ESHOP_REPOSITORY: 'rrodriguez25/eShop' }, '2026-12-14T04:00:00Z', versions).eshopRepository, 'rrodriguez25/eShop');
  assert.equal(collectMetadata({}, '2026-12-14T04:00:00Z', versions).eshopRepository, 'dotnet/eShop');
});

test('Metadata - A scoped run is titled Scoped tests, with the pull request branch', () => {
  const versions = { playwright: '1', chromium: '1' };
  const scoped = collectMetadata({ SCOPED: 'true', GITHUB_REF_NAME: '51/merge', GITHUB_HEAD_REF: 'feat/x' }, '2026-12-14T04:00:00Z', versions);
  const regression = collectMetadata({ GITHUB_REF_NAME: 'main' }, '2026-12-14T04:00:00Z', versions);

  assert.equal(scoped.title, 'Scoped tests on feat/x');
  assert.equal(scoped.branch, 'feat/x');
  assert.equal(regression.title, 'Regression on main');
});

test('Metadata - Reads versions and the run URL from the environment', () => {
  const metadata = collectMetadata({
    GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '42', GITHUB_SHA: 'abc123',
    GITHUB_REF_NAME: 'feat/x', ESHOP_REF: 'eshop-sha', RUNNER_OS: 'Linux', SHARDS: '4',
  }, '2026-12-14T04:00:00Z');

  assert.equal(metadata.runUrl, 'https://github.com/o/r/actions/runs/42');
  assert.equal(metadata.branch, 'feat/x');
  assert.equal(metadata.suiteCommit, 'abc123');
  assert.equal(metadata.eshopRef, 'eshop-sha');
  assert.equal(metadata.runnerOs, 'Linux');
  assert.equal(metadata.shards, 4);
  assert.match(metadata.playwright, /^\d+\.\d+\.\d+/);
  assert.match(metadata.chromium, /^\d+\./);
  assert.equal(metadata.node, process.version);
});

function coverageEntry(date: string, scenarios: number | null, covered?: number, owed?: number, tests?: number): CoverageHistoryEntry {
  const counts = covered === undefined || owed === undefined ? {} : { scenariosCovered: covered, scenariosOwed: owed };
  const testCount = tests === undefined ? {} : { tests };
  return { date: `${date}T09:05:00Z`, commit: 'abc1234', screens: 0.5, endpoints: 0.6, scenarios, ui: 0.5, api: 0.4, ...counts, ...testCount };
}

const LINKS = { summary: 'https://site/latest/', regressions: 'https://site/regressions/' };
const trendCard = (html: string) => html.match(/<section class="card trend">[\s\S]*?<\/section>/)?.[0] ?? '';

test('Coverage page - The trend card shows today and a column per window', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);
  const card = trendCard(html);

  assert.match(card, /<h2>Coverage Trend <span class="muted small">Scenario Coverage · All modules<\/span><\/h2>/);
  assert.doesNotMatch(card, /class="n"/, 'the Scenarios tile above already shows today\'s figure');
  assert.equal(card.match(/40% → 46%/g)?.length, 3, 'each window shows its from → to percents');
  for (const window of ['Last 3 days', 'Last 7 days', 'Last 15 days']) assert.ok(card.includes(window), window);
  assert.match(card, /<span style="color:var\(--pass\)">\+6 pts<\/span>/);
  assert.match(card, /Tests count 210 → 219 \(\+9\)/);
  assert.doesNotMatch(card, /Tested/);
  assert.match(card, /Scenarios Count 145 → 160 \(\+15\)/);
  assert.doesNotMatch(card, /Covered|Owed/);
  assert.match(card, /more scenarios tested; catalog grew/);
  assert.equal(card.match(/since 2026-12-01 \(first\)/g)?.length, 1, '15 days reaches past the first measurement');
  assert.equal(card.match(/vs 2026-12-01/g)?.length, 2, '3 and 7 days reach it');
  assert.doesNotMatch(card, /[+−-]\d+%/, 'a change is written in pts, never %');
});

test('Coverage page - Critical business paths: how many are covered, each path with its coverage, and the outstanding ones opening to their risk', () => {
  const report: CoverageReport = { ...COVERAGE, critical: [
    { id: 'ORD-FX-BUY', module: 'ordering', name: 'Successful purchase', behaviour: 'A customer buys', risk: "Customers can't <buy>", state: 'covered', tests: ['tests/ui/ordering.ui.spec.ts:371 Buying › Ordering - Buys'] },
    { id: 'ORD-FX-LAST', module: 'ordering', name: 'Concurrent last-unit purchase', behaviour: 'Last unit', risk: 'Both customers are charged', state: 'blocked', tests: ['tests/api/ordering.api.spec.ts:423 Stock › Ordering - Last unit'] },
    { id: 'WHK-FX-PAID', module: 'webhooks', name: 'Order-paid notifications', behaviour: 'Partners are told', risk: 'Partners never hear', state: 'missing', tests: [] },
    { id: 'BSK-FX-OLD', module: 'basket', behaviour: 'Measured before names', risk: 'R', state: 'covered', tests: ['tests/ui/basket.ui.spec.ts:9 Bag › Basket - Guest buys'] },
  ] };
  const html = renderCoveragePage(report, [], LINKS);
  const card = html.match(/<section class="card critical"[\s\S]*?<\/section>/)?.[0] ?? '';
  const row = (id: string) => card.match(new RegExp(`<tr data-flow="${id}">[\\s\\S]*?</tr>`))?.[0] ?? '';
  const risks = card.match(/<div class="risks">[\s\S]*$/)?.[0] ?? '';

  assert.ok(card.includes('<h2>Critical business paths</h2>'));
  assert.match(card, /<div class="n">2\/4<\/div><div class="l">Critical paths covered<\/div>/);
  assert.match(card, /<li>50% covered<\/li><li>1 blocked by a known bug<\/li><li>1 not covered<\/li>/);
  assert.match(card, /<th>Critical path<\/th><th>Behaviour<\/th><th class="status">Coverage<\/th><\/tr>/);
  assert.match(row('ORD-FX-BUY'), /<td>Successful purchase<\/td><td class="behaviour">A customer buys<\/td><td class="status"><span class="pill high">Covered<\/span><\/td>/);
  assert.match(row('BSK-FX-OLD'), /<td>Guest buys<\/td>/, 'a report measured before names takes the name from its test');
  assert.match(risks, /<h3>Outstanding critical risks \(2\)<\/h3>/);
  assert.match(risks, /<details class="risk"><summary><span class="pill moderate">Blocked by a known bug<\/span> Concurrent last-unit purchase<\/summary><p>Both customers are charged<\/p><p class="small muted">Tested by: Ordering - Last unit<\/p><\/details>/);
  assert.match(risks, /<summary><span class="pill low">Not covered<\/span> Order-paid notifications<\/summary><p>Partners never hear<\/p><p class="small muted">No test claims this path.<\/p>/);
  assert.ok(!risks.includes('Successful purchase'), 'a covered path is no risk');
  assert.ok(html.indexOf('By module') < html.indexOf('card critical'), 'below the module table');
  assert.ok(!renderCoveragePage(COVERAGE, [], LINKS).includes('card critical'), 'a report measured before flows were marked has no card');
});

test('Coverage page - No outstanding risks list when every critical path is covered', () => {
  const report: CoverageReport = { ...COVERAGE, critical: [
    { id: 'ORD-FX-BUY', module: 'ordering', name: 'Successful purchase', behaviour: 'B', risk: 'R', state: 'covered', tests: ['t:1 D › Ordering - Buys'] },
  ] };

  assert.ok(!renderCoveragePage(report, [], LINKS).includes('Outstanding critical risk'));
});

test('Coverage page - Scenario Coverage leads the first row, larger, with Screens and Endpoints on its right', () => {
  const html = renderCoveragePage(COVERAGE, [], LINKS);
  const tiles = html.match(/<section class="kpis coverage-tiles">[\s\S]*?<\/section>/)?.[0] ?? '';
  const labels = [...tiles.matchAll(/<div class="t">([^<]*)<\/div>/g)].map((m) => m[1]);

  assert.deepEqual(labels, ['Scenario Coverage', 'Screens', 'Endpoints']);
  assert.match(tiles, /^<section class="kpis coverage-tiles">\s*<div class="kpi lead"><div class="t">Scenario Coverage<\/div><div class="n">75% <span class="pill moderate">Moderate<\/span><\/div><div class="small muted">Scenarios: UI 75% · API —<\/div><\/div>/);
  assert.match(tiles, /<div class="kpi"><div class="t">Screens<\/div><div class="n">50%<\/div><div class="small muted">2 of 4 reached<\/div><\/div>/);
  assert.match(tiles, /<div class="kpi"><div class="t">Endpoints<\/div><div class="n">100%<\/div>/);
  assert.doesNotMatch(html, /Overall Coverage Score/);
  assert.match(html, /<th>Rating<\/th>/);
});

test('Coverage page - Modules and By module come before Coverage Trend, then Suite Growth', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);
  const headings = [...html.matchAll(/<h2>([^<]*)/g)].map((m) => (m[1] ?? '').trim());

  assert.deepEqual(headings, ['Modules', 'By module', 'Coverage Trend', 'Suite Growth']);
  assert.ok(html.indexOf('coverage-tiles') < html.indexOf('<h2>Modules'));
});

test('Coverage page - The tab, heading and title say Coverage Metrics', () => {
  const html = renderCoveragePage(COVERAGE, [], LINKS);

  assert.match(html, /<title>Coverage Metrics<\/title>/);
  assert.match(html, /<h1>Coverage Metrics<\/h1>/);
  assert.match(html, /aria-current="page"[^>]*>Coverage Metrics<\/a>|>Coverage Metrics<\/a>/);
});

test('Coverage page - A window with an unknown percent shows a dash for it', () => {
  const card = trendCard(renderCoveragePage(COVERAGE, [coverageEntry('2026-12-08', null), coverageEntry('2026-12-15', 0.46)], LINKS));

  assert.match(card, /— → 46%/);
});

test('Coverage page - A drop is red and written with a minus', () => {
  const card = trendCard(renderCoveragePage(COVERAGE, [coverageEntry('2026-12-08', 0.5), coverageEntry('2026-12-15', 0.46)], LINKS));

  assert.match(card, /<span style="color:var\(--fail\)">−4 pts<\/span>/);
  assert.match(card, /Tests count —/, 'no counts before the change was recorded');
});

test('Coverage page - A count the baseline day predates starts at the first day that has it, and says so', () => {
  // The published history: the first day was measured before counts were recorded.
  const firstDay = coverageEntry('2026-12-15', 0.46);
  const onlyToday = trendCard(renderCoveragePage(COVERAGE, [firstDay, coverageEntry('2026-12-16', 0.6, 175, 291, 325)], LINKS));
  const later = trendCard(renderCoveragePage(COVERAGE,
    [firstDay, coverageEntry('2026-12-16', 0.6, 175, 291, 325), coverageEntry('2026-12-17', 0.62, 180, 291, 330)], LINKS));

  assert.equal(onlyToday.match(/Tests count 325 <span class="muted">\(first counted 2026-12-16\)<\/span>/g)?.length, 3);
  assert.match(onlyToday, /Scenarios Count 291 <span class="muted">\(first counted 2026-12-16\)<\/span>/);
  assert.doesNotMatch(onlyToday, /Tests count —|no change/, 'no dash and no note when only today has the counts');
  assert.match(later, /Tests count 325 → 330 \(\+5\) <span class="muted">since 2026-12-16<\/span>/);
  assert.match(later, /more scenarios tested/);
});

test('Coverage page - No change is 0 pts, uncoloured', () => {
  const card = trendCard(renderCoveragePage(COVERAGE, [coverageEntry('2026-12-08', 0.46), coverageEntry('2026-12-15', 0.46)], LINKS));

  assert.match(card, /<span>0 pts<\/span>/);
});

test('Coverage page - A baseline date from the history file is escaped', () => {
  const card = trendCard(renderCoveragePage(COVERAGE, [{ ...coverageEntry('2026-12-01', 0.4), date: '<b>x</b>' }, coverageEntry('2026-12-15', 0.46)], LINKS));

  assert.doesNotMatch(card, /<b>x/);
  assert.match(card, /&lt;b&gt;x/);
});

test('Coverage page - One measurement says No earlier measurement', () => {
  const card = trendCard(renderCoveragePage(COVERAGE, [coverageEntry('2026-12-15', 0.46, 74, 160)], LINKS));

  assert.equal(card.match(/No earlier measurement/g)?.length, 3);
});

test('Coverage page - The graph has a 3 / 7 / 15 switch with 7 shown without script', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);

  for (const days of ['3', '7', '15']) assert.match(html, new RegExp(`<button type="button" data-range="${days}" aria-pressed="${days === '7'}">${days} days</button>`));
  assert.match(html, /<div data-panel="3" hidden>/);
  assert.match(html, /<div data-panel="7">/);
  assert.match(html, /<div data-panel="15" hidden>/);
  assert.match(html, /<script>[\s\S]*data-range[\s\S]*<\/script>/);
});

test('Coverage page - Suite Growth is the one graph card, with no Coverage Over Time and no explanation paragraph', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);
  const cards = [...html.matchAll(/<section class="card graph">[\s\S]*?<\/section>/g)].map((m) => m[0]);

  assert.equal(cards.length, 1);
  assert.match(cards[0] ?? '', /^<section class="card graph"><h2>Suite Growth <span class="muted small">Scenarios Count · Tests count<\/span><\/h2><div class="filters"/);
  assert.doesNotMatch(html, /Coverage Over Time|graph-intro/);
  assert.doesNotMatch(cards[0] ?? '', /<h3>/, 'one graph per card, named by its title');
});

test('Coverage page - Suite Growth counts scenarios and tests, in every range', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);
  const panels = [...html.matchAll(/<div data-panel="7">[\s\S]*?<\/svg>/g)].map((m) => m[0]);

  assert.equal(panels.length, 1, 'one count graph for 7 days');
  assert.match(panels[0] ?? '', /<title>Scenarios Count 2026-12-15: 160<\/title>/);
  assert.match(panels[0] ?? '', /<title>Tests count 2026-12-15: 219<\/title>/);
  assert.doesNotMatch(panels[0] ?? '', /Tested|74<\/title>/);
  assert.equal(html.match(/<div data-panel="3" hidden>/g)?.length, 1);
});

test('Coverage page - A checkbox per line shows or hides it in every range', () => {
  const html = renderCoveragePage(COVERAGE, [coverageEntry('2026-12-01', 0.4, 58, 145, 210), coverageEntry('2026-12-15', 0.46, 74, 160, 219)], LINKS);

  for (const [key, label] of [['count-scenarios', 'Scenarios Count'], ['count-tests', 'Tests count']]) {
    assert.match(html, new RegExp(`<label class="series-toggle"><input type="checkbox" data-toggle="${key}" checked><i[^>]*></i>${label}</label>`), key);
  }
  assert.equal(html.match(/class="series-toggle"/g)?.length, 2);
  assert.match(html, /<script>[\s\S]*data-toggle[\s\S]*<\/script>/);
});

test('Coverage page - No history shows placeholders, not a broken card', () => {
  const html = renderCoveragePage(COVERAGE, [], LINKS);

  assert.match(html, /No history yet/);
  assert.doesNotMatch(html, /data-panel/);
});

test('Metadata - Versions read unknown when the packages are not where expected', () => {
  assert.deepEqual(toolVersions(makeTempDir()), { playwright: 'unknown', chromium: 'unknown' });
});

test('Summary page - Critical business paths: how many pass, each path with its status, and the outstanding ones opening to their risk', () => {
  const flow = (id: string, name: string, status: FlowResult['status'], tests: FlowResult['tests'] = []): FlowResult =>
    ({ id, module: 'ordering', name, behaviour: `Behaviour of ${id}`, risk: `Risk of <${id}>`, status, tests });
  const html = renderSummaryPage(input({
    critical: {
      passing: 2,
      flows: [
        flow('ORD-FX-OK', 'Successful purchase', 'passing', [{ title: 'Ordering - Fine', result: 'passed' }]),
        flow('BSK-FX-OK', 'Guest login to purchase', 'passing', [{ title: 'Basket - Fine', result: 'passed' }]),
        flow('ORD-FX-LAST', 'Concurrent last-unit purchase', 'known-bug', [{ title: 'Ordering - Last unit', result: 'known-bug', bug: 'issue-2026-12-18-24858' }]),
        flow('ORD-FX-STOCK', 'Insufficient stock handling', 'failing', [{ title: 'Ordering - Stock <b>check</b>', result: 'failed' }, { title: 'Ordering - Other', result: 'passed' }]),
        flow('ORD-FX-SCOPED', 'Scoped out', 'not-run'),
        flow('WHK-FX-PAID', 'Order-paid notifications', 'not-tested'),
      ],
    },
  }));
  const card = html.match(/<section class="card" id="critical">[\s\S]*?<\/section>/)?.[0] ?? '';
  const row = (id: string) => card.match(new RegExp(`<tr data-flow="${id}">[\\s\\S]*?</tr>`))?.[0] ?? '';
  const risks = card.match(/<div class="risks">[\s\S]*?<\/div>(?=<p>)/)?.[0] ?? '';

  assert.ok(card.includes('<h2>Critical business paths</h2>'));
  assert.match(card, /<div class="n">2\/6<\/div><div class="l">Critical paths passed<\/div>/);
  assert.match(card, /<li>33% validated successfully<\/li><li>1 known defect<\/li><li>1 failed<\/li><li>1 not tested<\/li><li>1 not run<\/li>/);
  assert.match(card, /<th>Critical path<\/th><th>Behaviour<\/th><th class="status">Status<\/th><\/tr>/);
  assert.match(row('ORD-FX-OK'), /<td>Successful purchase<\/td><td class="behaviour">Behaviour of ORD-FX-OK<\/td><td class="status"><span class="pill ready">Passed<\/span><\/td>/);
  assert.match(row('ORD-FX-LAST'), /<td>Concurrent last-unit purchase<\/td><td class="behaviour">Behaviour of ORD-FX-LAST<\/td><td class="status"><span class="pill moderate">Known bug<\/span>/);
  assert.match(risks, /<h3>Outstanding critical risks \(3\)<\/h3>/);
  assert.match(risks, /<details class="risk"><summary><span class="pill moderate">Known bug<\/span> Concurrent last-unit purchase<\/summary><p>Risk of &lt;ORD-FX-LAST&gt;<\/p><p class="small muted">Tracking: <code>issue-2026-12-18-24858<\/code><\/p><\/details>/);
  assert.match(risks, /<summary><span class="pill blocked">Failed<\/span> Insufficient stock handling<\/summary><p>Risk of &lt;ORD-FX-STOCK&gt;<\/p><p class="small muted">Investigation required: Ordering - Stock &lt;b&gt;check&lt;\/b&gt; failed<\/p>/);
  assert.match(risks, /<summary><span class="pill blocked">Not tested<\/span> Order-paid notifications<\/summary><p>Risk of &lt;WHK-FX-PAID&gt;<\/p><p class="small muted">No @critical test claims this path.<\/p>/);
  assert.ok(!risks.includes('Successful purchase') && !risks.includes('Scoped out'), 'passing and not-run paths are no risk');
  assert.ok(card.includes('<button type="button" data-show-tag="@critical">Show critical tests</button>'), 'a button that filters the Tests table');
  assert.ok(html.indexOf('Hotspots') < html.indexOf('id="critical"') && html.indexOf('id="critical"') < html.indexOf('Failure analysis'), 'below Results, Health and Hotspots, above Failure analysis');
});

test('Summary page - One outstanding risk reads singular, and none shows no risks list', () => {
  const flows = (status: FlowResult['status']): FlowResult[] => [
    { id: 'A', module: 'ordering', name: 'Path A', behaviour: 'A', risk: 'R', status: 'passing', tests: [] },
    { id: 'B', module: 'ordering', name: 'Path B', behaviour: 'B', risk: 'R', status, tests: [{ title: 'Ordering - B', result: 'known-bug', bug: 'issue-2026-12-18-24858' }] },
  ];
  const one = renderSummaryPage(input({ critical: { passing: 1, flows: flows('known-bug') } }));
  const none = renderSummaryPage(input({ critical: { passing: 2, flows: flows('passing') } }));

  assert.match(one, /<h3>Outstanding critical risk \(1\)<\/h3>/);
  assert.match(one, /<li>50% validated successfully<\/li><li>1 known defect<\/li><\/ul>/);
  assert.ok(!none.includes('Outstanding critical risk'));
  assert.match(none, /<li>100% validated successfully<\/li><\/ul>/);
});

test('Summary page - A Critical flows tile among the counts jumps to the card, red when a flow fails or has no test', () => {
  const flows = (status: FlowResult['status']): FlowResult[] => [
    { id: 'A', module: 'ordering', name: 'Path A', behaviour: 'A', risk: 'R', status: 'passing', tests: [] },
    { id: 'B', module: 'ordering', name: 'Path B', behaviour: 'B', risk: 'R', status, tests: [] },
  ];
  const tile = (status: FlowResult['status'], passing: number) =>
    renderSummaryPage(input({ critical: { passing, flows: flows(status) } })).match(/<a class="kpi[^"]*" href="#critical">[\s\S]*?<\/a>/)?.[0] ?? '';

  assert.match(tile('passing', 2), /^<a class="kpi" href="#critical"><div class="n">2 \/ 2<\/div><div class="l">Critical paths passed<\/div><\/a>$/);
  assert.match(tile('failing', 1), /^<a class="kpi alert" href="#critical"><div class="n">1 \/ 2<\/div>/);
  assert.match(tile('not-tested', 1), /^<a class="kpi alert" href="#critical">/);
  assert.match(tile('known-bug', 1), /^<a class="kpi" href="#critical">/, 'a known bug is not a failure');
  assert.ok(!renderSummaryPage(input()).includes('href="#critical"'), 'no tile without critical flows');
});

test('Summary page - The Tests table has a Tags list to tick several of the run\'s tags, and a Reset button', () => {
  const html = renderSummaryPage(input({
    tests: [summaryTest({ registeredTags: ['@catalog', '@critical', '@smoke'] }), summaryTest({ registeredTags: ['@suite', '@api-contract'] }), summaryTest()],
  }));

  assert.match(html, /<details class="multi" data-multi="tags"><summary data-multi-label aria-label="Tags">All tags<\/summary>/);
  assert.deepEqual([...html.matchAll(/<input type="checkbox" data-tag value="([^"]+)"/g)].map((m) => m[1]), ['@api-contract', '@catalog', '@critical', '@smoke', '@suite']);
  assert.ok(!html.includes('<select data-list="tags"'), 'no single-choice list');
  assert.match(html, /<tr [^>]*data-tags=" @catalog @critical @smoke " /);
  assert.match(html, /<button type="button" data-reset>Reset<\/button>/);
  assert.match(html, /<section class="card" id="tests"><h2>Tests<\/h2>/, 'the critical button scrolls here');
});

test('Summary page - No critical line when the run has no critical test', () => {
  assert.ok(!renderSummaryPage(input()).includes('Critical business paths'));
});

test('Summary page - Failure analysis lists the 10 most recently logged known bugs this run hit, then how many more, linked to the Bugs page', () => {
  const day = (n: number) => `issue-2026-12-${String(n).padStart(2, '0')}-0000${n % 10}`;
  const bugged = (id: string) => summaryTest({ outcome: 'expected', status: 'failed', category: 'known-bug', knownBug: { bugId: id, outcome: 'present' } });
  const tests = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => bugged(day(n)));
  const html = renderSummaryPage(input({ tests: [...tests, bugged(day(12))] }));
  const known = html.match(/<tr><td>Known bug<ul class="small">([\s\S]*?)<\/ul><\/td><td class="num">(\d+)<\/td><\/tr>/);

  assert.deepEqual([...(known?.[1] ?? '').matchAll(/<code>([^<]+)<\/code>/g)].map((m) => m[1]), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map(day), 'newest first, each once');
  assert.match(known?.[1] ?? '', /<li class="muted">and 2 more on the <a href="https:\/\/site\/bugs\/">Bugs page<\/a><\/li>$/);
  assert.equal(known?.[2], '13', 'the count still counts every known-bug test');
});

test('Summary page - Off main the known-bug overflow names how many more, with no Bugs page link', () => {
  const tests = Array.from({ length: 11 }, (_, n) => summaryTest({ outcome: 'expected', status: 'failed', category: 'known-bug', knownBug: { bugId: `issue-2026-11-${String(n + 10)}-12345`, outcome: 'present' } }));
  const html = renderSummaryPage(input({ tests, links: { ...input().links, bugs: null } }));

  assert.match(html, /<li class="muted">and 1 more<\/li><\/ul>/);
  assert.match(html, /<code>issue-2026-11-20-12345<\/code><\/li><li>/, 'the newest leads');
});
