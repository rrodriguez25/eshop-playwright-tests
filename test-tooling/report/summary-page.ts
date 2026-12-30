/**
 * The run summary: merge readiness and regression health, the run's numbers, where it failed, and
 * every failure with its evidence. One static page; the Allure and Playwright reports hold the full detail.
 */
import { donutChart, trendChart } from './charts';
import type { CoverageReport } from './coverage';
import type { SummaryHistoryEntry } from './history';
import { escapeHtml, formatDuration, renderLayout } from './html';
import type { RunMetadata } from './metadata';
import { CRITICAL_TAG, type CriticalSummary, type FlowStatus, type FlowTest } from './critical';
import type { TestRecord } from './types';
import { KINDS, SOURCES } from '../types';
import { CATEGORY_LABELS, formatRate, healthRate, type Category, type RunCounts, type Verdict } from './verdict';

export interface SummaryTest extends TestRecord {
  /** Module id or `suite`. */
  area: string;
  category: Category | null;
  allureLink: string;
  /**
   * What the Tests table's lists filter on. A test claiming several rows matches a filter when any
   * one of them does. `modules`: its area, then the module of each row it claims. `kinds` and
   * `sources`: its rows' kinds and sources, empty when it claims none.
   */
  modules: string[];
  kinds: string[];
  sources: string[];
  /** Every registered tag the test has, area tags (`@catalog`, `@suite`) and cross tags (`@critical`) alike: what the Tags list filters on. */
  registeredTags: string[];
}

export interface SummaryPageInput {
  metadata: RunMetadata;
  verdict: Verdict;
  counts: RunCounts;
  durationMs: number;
  /** Workers per shard; null when not recorded. */
  workers: number | null;
  tests: SummaryTest[];
  /** Oldest first. */
  trend: SummaryHistoryEntry[];
  trendNote: string | null;
  coverage: CoverageReport | null;
  /** How each critical flow did; null when no @critical test ran. */
  critical: CriticalSummary | null;
  /** `coverage`, `regressions` and `bugs` are main's pages: null on a run off main (a branch Regression, Scoped tests), which gets no tab for them. */
  links: { allure: string; playwright: string; coverage: string | null; regressions: string | null; bugs: string | null; evidenceBase: string; siteUrl: string };
}

const TREND_RUNS = 20;
const TOP = 5;
const TRACE_VIEWER = 'https://trace.playwright.dev/?trace=';
const FILTERS: { id: Category | 'all'; label: string }[] = [
  { id: 'not-triaged', label: 'Failed' },
  { id: 'known-bug', label: 'Known bug' },
  { id: 'flaky', label: 'Flaky' },
  { id: 'all', label: 'All' },
];

const e = escapeHtml;

function header(input: SummaryPageInput): string {
  const m = input.metadata;
  const { verdict } = input;
  // The banner says only readiness, health and what they mean; how both are counted is in
  // docs/reporting.md.
  const headline = verdict.kind === 'INCOMPLETE' ? 'INCOMPLETE'
    : `${verdict.kind === 'READY' ? 'Ready' : 'Blocked'} · ${formatRate(verdict.health)} health`;
  const meaning = verdict.kind === 'INCOMPLETE' ? "No verdict: the run didn't test everything"
    : verdict.newFailures === 0 ? 'No new failures' : `${verdict.newFailures} new failure${verdict.newFailures === 1 ? '' : 's'}`;
  const reasons = verdict.kind === 'INCOMPLETE' ? `<ul>${verdict.reasons.map((r) => `<li>${e(r)}</li>`).join('')}</ul>` : '';
  const review = verdict.needsReview.length === 0 ? ''
    : `<div class="small">Looks fixed, needs review: ${verdict.needsReview.map((id) => `<code>${e(id)}</code>`).join(', ')}</div>`;
  const run = m.runUrl ? `<a href="${e(m.runUrl)}">GitHub Actions run</a>` : 'local run';
  // The eShop commit the suite tested, short and linked to its repository (a 40-character sha wraps).
  const eshop = /^[0-9a-f]{40}$/.test(m.eshopRef)
    ? `<a href="https://github.com/${e(m.eshopRepository)}/commit/${m.eshopRef}">${m.eshopRef.slice(0, 7)}</a>` : e(m.eshopRef);
  // Workers count per shard, so with several shards the figure says so.
  const workers = input.workers === null ? '—' : `${input.workers}${m.shards > 1 ? ' per shard' : ''}`;
  // Three per row: where and on what first, then the tools. Workers sits right below Shards.
  const meta: [string, string][] = [
    ['Environment', e(m.environment)], ['Branch', e(m.branch)], ['Started', e(m.startedAt.replace('T', ' ').slice(0, 16) + ' UTC')],
    ['eShop', eshop], ['Suite commit', e(m.suiteCommit.slice(0, 7))], ['Shards', e(String(m.shards))],
    ['Runner', e(m.runnerOs)], ['Node', e(m.node)], ['Workers', e(workers)],
    ['Playwright', e(m.playwright)], ['Chromium', e(m.chromium)],
  ];
  return `<section class="card header"><div><h1>${e(m.title)}</h1><p class="muted small">${run}</p>
<div class="meta">${meta.map(([k, v]) => `<span>${k}: <b>${v}</b></span>`).join('')}</div></div>
<div class="banner ${verdict.kind.toLowerCase()}"><div class="verdict">${e(headline)}</div><div>${e(meaning)}</div>${reasons}${review}</div></section>`;
}

/** A flow's status as the card shows it: the label and the pill colour, reusing the report's pills. */
const FLOW_STATUS: Record<FlowStatus, { label: string; pill: string }> = {
  passing: { label: 'Passed', pill: 'ready' },
  failing: { label: 'Failed', pill: 'blocked' },
  'known-bug': { label: 'Known bug', pill: 'moderate' },
  'not-run': { label: 'Not run', pill: 'none' },
  'not-tested': { label: 'Not tested', pill: 'blocked' },
};

/**
 * The critical business paths (catalog rows marked critical): how many passed, each path with its
 * status, and the outstanding risks, the paths with a known bug, a failure or no test, each opening
 * to its business risk and what to do about it. Below the charts; a tile among the counts links here.
 */
function criticalFlows(input: SummaryPageInput): string {
  const c = input.critical;
  if (c === null) return '';
  const total = c.flows.length;
  const count = (status: FlowStatus) => c.flows.filter((flow) => flow.status === status).length;
  const facts = [
    `${total === 0 ? 0 : Math.round((c.passing / total) * 100)}% validated successfully`,
    ...([['known-bug', 'known defect', 'known defects'], ['failing', 'failed', 'failed'], ['not-tested', 'not tested', 'not tested'], ['not-run', 'not run', 'not run']] as const)
      .flatMap(([status, one, many]) => { const n = count(status); return n === 0 ? [] : [`${n} ${n === 1 ? one : many}`]; }),
  ];
  const rows = c.flows.map((flow) => {
    const status = FLOW_STATUS[flow.status];
    return `<tr data-flow="${e(flow.id)}"><td>${e(flow.name)}</td><td class="behaviour">${e(flow.behaviour)}</td><td class="status"><span class="pill ${status.pill}">${status.label}</span></td></tr>`;
  }).join('\n');
  const outstanding = c.flows.filter((flow) => flow.status === 'known-bug' || flow.status === 'failing' || flow.status === 'not-tested');
  const risks = outstanding.length === 0 ? '' : `<div class="risks"><h3>Outstanding critical risk${outstanding.length === 1 ? '' : 's'} (${outstanding.length})</h3>${outstanding.map((flow) => {
    const status = FLOW_STATUS[flow.status];
    const bugs = [...new Set(flow.tests.flatMap((t) => (t.bug ? [t.bug] : [])))];
    const failed = flow.tests.filter((t) => t.result === 'failed').map((t) => `${e(t.title)} failed`);
    const next = flow.status === 'known-bug' ? `Tracking: ${bugs.map((bug) => `<code>${e(bug)}</code>`).join(', ')}`
      : flow.status === 'failing' ? `Investigation required: ${failed.join('; ')}`
        : `No ${CRITICAL_TAG} test claims this path.`;
    return `<details class="risk"><summary><span class="pill ${status.pill}">${status.label}</span> ${e(flow.name)}</summary><p>${e(flow.risk)}</p><p class="small muted">${next}</p></details>`;
  }).join('')}</div>`;
  // Sets the Tests table to every critical test, whatever its result (the script wires it up).
  const show = `<p><button type="button" data-show-tag="${CRITICAL_TAG}">Show critical tests</button></p>`;
  return `<section class="card" id="critical"><h2>Critical business paths</h2>
<div class="paths-head"><div class="paths-stat"><div class="n">${c.passing}/${total}</div><div class="l">Critical paths passed</div></div><ul class="paths-facts">${facts.map((fact) => `<li>${fact}</li>`).join('')}</ul></div>
<table class="flows"><thead><tr><th>Critical path</th><th>Behaviour</th><th class="status">Status</th></tr></thead><tbody>${rows}</tbody></table>${risks}${show}</section>`;
}

/** The critical flows' count among the tiles, a link to their card; red when a flow failed or has no test. */
function criticalTile(input: SummaryPageInput): string {
  const c = input.critical;
  if (c === null) return '';
  const alert = c.flows.some((flow) => flow.status === 'failing' || flow.status === 'not-tested');
  return `<a class="kpi${alert ? ' alert' : ''}" href="#critical"><div class="n">${c.passing} / ${c.flows.length}</div><div class="l">Critical paths passed</div></a>`;
}

function kpis(input: SummaryPageInput): string {
  const c = input.counts;
  // The tiles add up to Total; flaky failures are counted in Failed, so they're a line under it.
  const flaky = c.flaky > 0 ? `${c.flaky} flaky` : null;
  const tiles: [string, string, string | null][] = [
    [String(c.total), 'Total', null], [String(c.passed), 'Passed', null], [String(c.failed), 'Failed', flaky],
    [String(c.knownBugs), 'Known bugs', null], [String(c.skipped), 'Skipped', null], [formatDuration(input.durationMs), 'Total duration', null],
  ];
  return `<section class="kpis">${tiles.map(([n, l, sub]) =>
    `<div class="kpi"><div class="n">${e(n)}</div><div class="l">${l}</div>${sub === null ? '' : `<div class="sub">${e(sub)}</div>`}</div>`).join('')}${criticalTile(input)}</section>`;
}

function areaName(area: string, coverage: CoverageReport | null): string {
  if (area === 'suite') return 'Suite';
  return coverage?.modules.find((m) => m.id === area)?.name ?? area.charAt(0).toUpperCase() + area.slice(1);
}

function hotspots(input: SummaryPageInput): string {
  const areas = [...new Set(input.tests.map((t) => t.area))].sort((a, b) => (a === 'suite' ? 1 : b === 'suite' ? -1 : a.localeCompare(b)));
  const rows = areas.map((area) => {
    const rate = healthRate(input.tests.filter((t) => t.area === area));
    const module = input.coverage?.modules.find((m) => m.id === area);
    const covered = module && module.rows.total > 0 ? `${module.rows.covered} / ${module.rows.total}` : '—';
    const width = rate === null ? 0 : Math.round(rate * 100);
    return `<tr><td>${e(areaName(area, input.coverage))}</td><td class="num">${rate === null ? '—' : formatRate(rate)}</td>
<td style="width:40%"><div class="bar"><span style="width:${width}%"></span></div></td><td class="num">${covered}</td></tr>`;
  }).join('');
  return `<section class="card"><h2>Hotspots</h2><table><thead><tr><th>Area</th><th class="num">Health</th><th></th>
<th class="num">Scenarios covered</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function cards(input: SummaryPageInput): string {
  const centre = input.verdict.health === null ? '—' : formatRate(input.verdict.health);
  const trend = input.trend.slice(-TREND_RUNS);
  const note = input.trendNote ? `<p class="muted small">${e(input.trendNote)}</p>` : '';
  const trendBody = trend.length === 0 ? '<p class="placeholder">No history yet</p>' : trendChart(trend);
  return `<div class="grid3"><section class="card"><h2>Results</h2>${donutChart(input.counts, centre)}</section>
<section class="card"><h2>Health, last ${TREND_RUNS} runs</h2>${note}${trendBody}</section>${hotspots(input)}</div>`;
}

/** How many of the run's known bugs Failure analysis names; the Bugs page has them all. */
const KNOWN_BUGS_SHOWN = 10;

/**
 * The known bugs this run hit, the most recently logged first (an id starts with the day it was
 * logged), the first KNOWN_BUGS_SHOWN of them, then how many more, linked to the Bugs page on main.
 */
function knownBugList(tests: readonly SummaryTest[], bugsPage: string | null): string {
  const ids = [...new Set(tests.flatMap((t) => (t.knownBug ? [t.knownBug.bugId] : [])))].sort().reverse();
  const shown = ids.slice(0, KNOWN_BUGS_SHOWN).map((id) => `<li><code>${e(id)}</code></li>`).join('');
  const more = ids.length - KNOWN_BUGS_SHOWN;
  if (more <= 0) return shown;
  const where = bugsPage === null ? '' : ` on the <a href="${e(bugsPage)}">Bugs page</a>`;
  return `${shown}<li class="muted">and ${more} more${where}</li>`;
}

function analysis(input: SummaryPageInput): string {
  const categories = (Object.keys(CATEGORY_LABELS) as Category[]).map((category) => {
    const tests = input.tests.filter((t) => t.category === category);
    const bugs = category === 'known-bug' ? knownBugList(tests, input.links.bugs) : '';
    return `<tr><td>${CATEGORY_LABELS[category]}${bugs ? `<ul class="small">${bugs}</ul>` : ''}</td><td class="num">${tests.length}</td></tr>`;
  }).join('');

  const flakyRuns = new Map<string, number>();
  const thisRun = input.tests.filter((t) => t.category === 'flaky').map((t) => t.title);
  for (const title of [...input.trend.flatMap((entry) => entry.flakyTests), ...thisRun]) {
    flakyRuns.set(title, (flakyRuns.get(title) ?? 0) + 1);
  }
  const flaky = [...flakyRuns].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOP)
    .map(([title, runs]) => `<tr><td>${e(title)}</td><td class="num">${runs} run${runs === 1 ? '' : 's'}</td></tr>`).join('');
  const slow = [...input.tests].sort((a, b) => b.durationMs - a.durationMs).slice(0, TOP)
    .map((t) => `<tr><td>${e(t.title)}</td><td class="num">${formatDuration(t.durationMs)}</td></tr>`).join('');
  const none = '<tr><td class="placeholder" colspan="2">None</td></tr>';
  return `<div class="grid2"><section class="card"><h2>Failure analysis</h2><table><tbody>${categories}</tbody></table></section>
<section class="card"><h2>Flaky &amp; slow</h2><h3>Marked flaky by Allure, most runs</h3><table><tbody>${flaky || none}</tbody></table>
<h3 style="margin-top:12px">Slowest in this run</h3><table><tbody>${slow || none}</tbody></table></section></div>`;
}

function evidence(test: SummaryTest, links: SummaryPageInput['links']): string {
  const parts: string[] = [];
  if (test.error) parts.push(`<pre>${e(test.error)}</pre>`);
  if (test.evidence.screenshot) parts.push(`<img src="${e(links.evidenceBase + test.evidence.screenshot)}" alt="Screenshot of ${e(test.title)}" loading="lazy">`);
  const traceUrl = test.evidence.trace ? new URL(links.evidenceBase + test.evidence.trace, links.siteUrl).href : null;
  const actions = [
    traceUrl ? `<a href="${e(TRACE_VIEWER + encodeURIComponent(traceUrl))}" target="_blank" rel="noopener">Open trace</a>` : '',
    `<a href="${e(test.allureLink)}" target="_blank" rel="noopener">Open in Allure</a>`,
  ].filter(Boolean).join(' · ');
  if (test.steps.length > 0) parts.push(`<ol class="small">${test.steps.map((s) => `<li>${e(s)}</li>`).join('')}</ol>`);
  parts.push(`<div class="small">${e(test.file)}:${test.line} · ${actions}</div>`);
  return `<div class="evidence">${parts.join('')}</div>`;
}

/** A catalog value as a list shows it: `business-rule` → "Business rule". */
function valueLabel(value: string): string {
  const words = value.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function testsTable(input: SummaryPageInput): string {
  const buttons = FILTERS.map((f, i) => `<button type="button" data-filter="${f.id}" aria-pressed="${i === 0}">${f.label}</button>`).join('');
  let shown = 0;
  const rows = input.tests.map((test) => {
    const kind = test.category ?? (test.outcome === 'skipped' ? 'skipped' : 'passed');
    const label = test.category ? CATEGORY_LABELS[test.category] : kind === 'skipped' ? 'Skipped' : 'Passed';
    const visible = kind === FILTERS[0]?.id;
    if (visible) shown += 1;
    // What the search box matches: title, file and claimed rows, lower case.
    const text = [test.title, test.file, ...test.claims].join(' ').toLowerCase();
    // Space-separated and padded, so the script matches a whole value: ' edge ' never matches 'edge-case'.
    const list = (values: string[]) => e(` ${values.join(' ')} `);
    return `<tr data-modules="${list(test.modules)}" data-kinds="${list(test.kinds)}" data-sources="${list(test.sources)}" data-tags="${list(test.registeredTags)}" data-time="${test.durationMs}" data-text="${e(text)}" data-category="${kind}"${visible ? '' : ' hidden'}><td><details><summary>${e(test.title)}</summary>${evidence(test, input.links)}</details></td>
<td>${e(areaName(test.area, input.coverage))}</td><td>${label}</td><td class="small">${test.claims.map(e).join('<br>') || '—'}</td>
<td class="num">${formatDuration(test.durationMs)}</td></tr>`;
  }).join('');
  const modules = [...new Set(input.tests.flatMap((t) => t.modules))]
    .map((area) => ({ area, name: areaName(area, input.coverage) }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => `<option value="${e(m.area)}">${e(m.name)}</option>`).join('');
  // The catalog's own order (happy first), keeping only values some test in the run has.
  const options = (all: readonly string[], present: string[]) =>
    all.filter((value) => present.includes(value)).map((value) => `<option value="${e(value)}">${e(valueLabel(value))}</option>`).join('');
  const kinds = options(KINDS, input.tests.flatMap((t) => t.kinds));
  const sources = options(SOURCES, input.tests.flatMap((t) => t.sources));
  const tags = [...new Set(input.tests.flatMap((t) => t.registeredTags))].sort()
    .map((tag) => `<label><input type="checkbox" data-tag value="${e(tag)}"> ${e(tag)}</label>`).join('');
  const sortable = (key: string, label: string, className = '') =>
    `<th${className ? ` class="${className}"` : ''} aria-sort="none"><button type="button" data-sort="${key}">${label}</button></th>`;
  return `<section class="card" id="tests"><h2>Tests</h2><div class="filters" role="group" aria-label="Show">${buttons}</div>
<div class="table-tools"><input type="search" data-search placeholder="Search tests, files or rows" aria-label="Search tests">
<select data-list="modules" aria-label="Module"><option value="">All modules</option>${modules}</select>
<select data-list="kinds" aria-label="Scenario kind"><option value="">All scenario kinds</option>${kinds}</select>
<select data-list="sources" aria-label="Scenario source"><option value="">All scenario sources</option>${sources}</select>
<details class="multi" data-multi="tags"><summary data-multi-label aria-label="Tags">All tags</summary><div class="multi-menu">${tags}</div></details>
<button type="button" data-reset>Reset</button>
<span data-count class="muted small">Showing ${shown} of ${input.tests.length}</span></div>
<table><thead><tr>${sortable('title', 'Test')}${sortable('module', 'Module')}${sortable('category', 'Category')}<th>Rows claimed</th>${sortable('time', 'Time', 'num')}</tr></thead>
<tbody data-tests>${rows}</tbody></table></section>`;
}

// The category buttons, the search box, the module, kind and source lists and the Tags list combine:
// a row shows when it passes all of them. A list matches a test when any of its values (one per
// claimed row) is the one chosen; the Tags list, where several can be ticked, when the test has any
// ticked tag. A column header sorts by that column, ascending then
// descending. Reset goes back to how the page opened; Show critical tests shows every @critical test.
const FILTER_SCRIPT = `
(function () {
  var body = document.querySelector('tbody[data-tests]');
  if (!body) return;
  var rows = Array.prototype.slice.call(body.querySelectorAll('tr[data-category]'));
  var search = document.querySelector('[data-search]');
  var lists = Array.prototype.slice.call(document.querySelectorAll('select[data-list]'));
  var count = document.querySelector('[data-count]');
  var tagBoxes = Array.prototype.slice.call(document.querySelectorAll('input[data-tag]'));
  var tagLabel = document.querySelector('[data-multi-label]');
  function tickedTags() { return tagBoxes.filter(function (box) { return box.checked; }).map(function (box) { return box.value; }); }
  function labelTags() {
    var ticked = tickedTags();
    if (tagLabel) tagLabel.textContent = ticked.length === 0 ? 'All tags' : ticked.length === 1 ? ticked[0] : ticked.length + ' tags';
  }
  var pressed = document.querySelector('[data-filter][aria-pressed="true"]');
  var category = pressed ? pressed.getAttribute('data-filter') : 'all';
  // What Reset goes back to: the category the page opened on and the rows' first order.
  var startCategory = category;
  var startOrder = rows.slice();
  function setCategory(id) {
    category = id;
    document.querySelectorAll('[data-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === id)); });
  }
  function clearFilters() {
    search.value = '';
    lists.forEach(function (list) { list.value = ''; });
    tagBoxes.forEach(function (box) { box.checked = false; });
    labelTags();
  }
  function apply() {
    var words = search.value.toLowerCase().split(/\\s+/).filter(Boolean);
    var shown = 0;
    var ticked = tickedTags();
    rows.forEach(function (row) {
      var text = row.getAttribute('data-text');
      row.hidden = !((category === 'all' || row.getAttribute('data-category') === category)
        && lists.every(function (list) {
          return !list.value || row.getAttribute('data-' + list.getAttribute('data-list')).indexOf(' ' + list.value + ' ') !== -1;
        })
        && (ticked.length === 0 || ticked.some(function (tag) { return row.getAttribute('data-tags').indexOf(' ' + tag + ' ') !== -1; }))
        && words.every(function (word) { return text.indexOf(word) !== -1; }));
      if (!row.hidden) shown += 1;
    });
    count.textContent = 'Showing ' + shown + ' of ' + rows.length;
  }
  document.querySelectorAll('[data-filter]').forEach(function (button) {
    button.addEventListener('click', function () {
      setCategory(button.getAttribute('data-filter'));
      apply();
    });
  });
  search.addEventListener('input', apply);
  lists.forEach(function (list) { list.addEventListener('change', apply); });
  tagBoxes.forEach(function (box) { box.addEventListener('change', function () { labelTags(); apply(); }); });
  // The Tags list closes on a click outside it.
  var multi = document.querySelector('details[data-multi]');
  if (multi) document.addEventListener('click', function (event) { if (multi.open && !multi.contains(event.target)) multi.open = false; });
  var reset = document.querySelector('[data-reset]');
  if (reset) reset.addEventListener('click', function () {
    setCategory(startCategory);
    clearFilters();
    document.querySelectorAll('th[aria-sort]').forEach(function (h) { h.setAttribute('aria-sort', 'none'); });
    rows = startOrder.slice();
    rows.forEach(function (row) { body.appendChild(row); });
    apply();
  });
  // A button elsewhere on the page that shows every test with one tag, whatever its result.
  document.querySelectorAll('[data-show-tag]').forEach(function (button) {
    button.addEventListener('click', function () {
      var tag = button.getAttribute('data-show-tag');
      var box = tagBoxes.filter(function (b) { return b.value === tag; })[0];
      if (!box) return;
      setCategory('all');
      clearFilters();
      box.checked = true;
      labelTags();
      apply();
      var section = document.getElementById('tests');
      if (section) section.scrollIntoView();
    });
  });
  function key(row, by) {
    if (by === 'time') return Number(row.getAttribute('data-time'));
    var cell = by === 'title' ? row.querySelector('summary') : row.cells[by === 'module' ? 1 : 2];
    return cell ? cell.textContent.toLowerCase() : '';
  }
  document.querySelectorAll('[data-sort]').forEach(function (button) {
    button.addEventListener('click', function () {
      var th = button.parentNode;
      var by = button.getAttribute('data-sort');
      var direction = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
      document.querySelectorAll('th[aria-sort]').forEach(function (h) { h.setAttribute('aria-sort', 'none'); });
      th.setAttribute('aria-sort', direction);
      var sign = direction === 'ascending' ? 1 : -1;
      rows.sort(function (a, b) {
        var x = key(a, by), y = key(b, by);
        return sign * (x < y ? -1 : x > y ? 1 : 0);
      });
      rows.forEach(function (row) { body.appendChild(row); });
    });
  });
})();`;

export function renderSummaryPage(input: SummaryPageInput): string {
  return renderLayout({
    title: `${input.metadata.title}: ${{ READY: 'Ready', BLOCKED: 'Blocked', INCOMPLETE: 'Incomplete' }[input.verdict.kind]}`,
    tabs: [
      { label: 'Run summary', href: './', current: true },
      ...(input.links.coverage === null ? [] : [{ label: 'Coverage Metrics', href: input.links.coverage }]),
      ...(input.links.regressions === null ? [] : [{ label: 'Regression runs', href: input.links.regressions }]),
      ...(input.links.bugs === null ? [] : [{ label: 'Bugs', href: input.links.bugs }]),
      { label: 'Full Allure report ↗', href: input.links.allure, external: true },
      { label: 'Playwright report ↗', href: input.links.playwright, external: true },
    ],
    body: [header(input), kpis(input), cards(input), criticalFlows(input), analysis(input), testsTable(input)].join('\n'),
    script: FILTER_SCRIPT,
  });
}
