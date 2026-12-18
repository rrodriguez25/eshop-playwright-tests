/**
 * The run summary: merge readiness and regression health, the run's numbers, where it failed, and
 * every failure with its evidence. One static page; the Allure and Playwright reports hold the full detail.
 */
import { donutChart, trendChart } from './charts';
import type { CoverageReport } from './coverage';
import type { SummaryHistoryEntry } from './history';
import { escapeHtml, formatDuration, renderLayout } from './html';
import type { RunMetadata } from './metadata';
import type { TestRecord } from './types';
import { CATEGORY_LABELS, formatRate, healthRate, type Category, type RunCounts, type Verdict } from './verdict';

export interface SummaryTest extends TestRecord {
  /** Module id or `suite`. */
  area: string;
  category: Category | null;
  allureLink: string;
}

export interface SummaryPageInput {
  metadata: RunMetadata;
  verdict: Verdict;
  counts: RunCounts;
  durationMs: number;
  tests: SummaryTest[];
  /** Oldest first. */
  trend: SummaryHistoryEntry[];
  trendNote: string | null;
  coverage: CoverageReport | null;
  links: { allure: string; playwright: string; coverage: string; regressions: string; evidenceBase: string; siteUrl: string };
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
  // The eShop commit the suite tested, short and linked to dotnet/eShop (a 40-character sha wraps).
  const eshop = /^[0-9a-f]{40}$/.test(m.eshopRef)
    ? `<a href="https://github.com/dotnet/eShop/commit/${m.eshopRef}">${m.eshopRef.slice(0, 7)}</a>` : e(m.eshopRef);
  // Three per row: where and on what first, then the tools.
  const meta: [string, string][] = [
    ['Environment', e(m.environment)], ['Branch', e(m.branch)], ['Started', e(m.startedAt.replace('T', ' ').slice(0, 16) + ' UTC')],
    ['eShop', eshop], ['Suite commit', e(m.suiteCommit.slice(0, 7))], ['Shards', e(String(m.shards))],
    ['Runner', e(m.runnerOs)], ['Node', e(m.node)], ['Playwright', e(m.playwright)],
    ['Chromium', e(m.chromium)],
  ];
  return `<section class="card header"><div><h1>${e(m.title)}</h1><p class="muted small">${run}</p>
<div class="meta">${meta.map(([k, v]) => `<span>${k}: <b>${v}</b></span>`).join('')}</div></div>
<div class="banner ${verdict.kind.toLowerCase()}"><div class="verdict">${e(headline)}</div><div>${e(meaning)}</div>${reasons}${review}</div></section>`;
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
    `<div class="kpi"><div class="n">${e(n)}</div><div class="l">${l}</div>${sub === null ? '' : `<div class="sub">${e(sub)}</div>`}</div>`).join('')}</section>`;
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

function analysis(input: SummaryPageInput): string {
  const categories = (Object.keys(CATEGORY_LABELS) as Category[]).map((category) => {
    const tests = input.tests.filter((t) => t.category === category);
    const bugs = category === 'known-bug'
      ? [...new Set(tests.flatMap((t) => (t.knownBug ? [t.knownBug.bugId] : [])))].map((id) => `<li><code>${e(id)}</code></li>`).join('')
      : '';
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

function testsTable(input: SummaryPageInput): string {
  const buttons = FILTERS.map((f, i) => `<button type="button" data-filter="${f.id}" aria-pressed="${i === 0}">${f.label}</button>`).join('');
  const rows = input.tests.map((test) => {
    const kind = test.category ?? (test.outcome === 'skipped' ? 'skipped' : 'passed');
    const label = test.category ? CATEGORY_LABELS[test.category] : kind === 'skipped' ? 'Skipped' : 'Passed';
    const hidden = kind === FILTERS[0]?.id ? '' : ' hidden';
    return `<tr data-category="${kind}"${hidden}><td><details><summary>${e(test.title)}</summary>${evidence(test, input.links)}</details></td>
<td>${e(areaName(test.area, input.coverage))}</td><td>${label}</td><td class="small">${test.claims.map(e).join('<br>') || '—'}</td>
<td class="num">${formatDuration(test.durationMs)}</td></tr>`;
  }).join('');
  return `<section class="card"><h2>Tests</h2><div class="filters" role="group" aria-label="Show">${buttons}</div>
<table><thead><tr><th>Test</th><th>Module</th><th>Category</th><th>Rows claimed</th><th class="num">Time</th></tr></thead>
<tbody>${rows}</tbody></table></section>`;
}

const FILTER_SCRIPT = `
document.querySelectorAll('[data-filter]').forEach(function (button) {
  button.addEventListener('click', function () {
    var filter = button.getAttribute('data-filter');
    document.querySelectorAll('[data-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
    document.querySelectorAll('tr[data-category]').forEach(function (row) {
      row.hidden = filter !== 'all' && row.getAttribute('data-category') !== filter;
    });
  });
});`;

export function renderSummaryPage(input: SummaryPageInput): string {
  return renderLayout({
    title: `${input.metadata.title}: ${{ READY: 'Ready', BLOCKED: 'Blocked', INCOMPLETE: 'Incomplete' }[input.verdict.kind]}`,
    tabs: [
      { label: 'Run summary', href: './', current: true },
      { label: 'Coverage Metrics', href: input.links.coverage },
      { label: 'Regression runs', href: input.links.regressions },
      { label: 'Full Allure report ↗', href: input.links.allure, external: true },
      { label: 'Playwright report ↗', href: input.links.playwright, external: true },
    ],
    body: [header(input), kpis(input), cards(input), analysis(input), testsTable(input)].join('\n'),
    script: FILTER_SCRIPT,
  });
}
