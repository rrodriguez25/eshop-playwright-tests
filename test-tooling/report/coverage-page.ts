/**
 * The coverage page: how much of each module's scenario catalog the suite covers, measured by the
 * daily scheduled Regression on main. Rules: docs/reporting.md.
 */
import { lineChart } from './charts';
import { flowName } from './critical';
import { dailyPoints, lastDays, windowChange, WINDOWS, type Counts, type WindowDays } from './coverage-trend';
import { percent, type CoverageFigures, type CoverageReport, type CoverageStatus, type CriticalFlowCoverage, type ItemCoverage, type Ratio } from './coverage';
import type { CoverageHistoryEntry } from './history';
import { chartColor, escapeHtml, renderLayout } from './html';

const e = escapeHtml;
const STATUS_LABELS: Record<CoverageStatus, string> = { high: 'High', moderate: 'Moderate', low: 'Low', none: 'No catalog' };

function pct(ratio: Ratio): string {
  const value = percent(ratio);
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

/** A module cell: covered/total and the percent, or a dash when nothing is owed. */
function cell(ratio: Ratio): string {
  return percent(ratio) === null ? '—' : `${ratio.covered}/${ratio.total} <span class="muted">${pct(ratio)}</span>`;
}

const pill = (status: CoverageStatus) => `<span class="pill ${status}">${STATUS_LABELS[status]}</span>`;

/**
 * Label first, then the figure. Scenario Coverage leads, larger, with the rating it earns;
 * Screens and Endpoints follow, smaller.
 */
function totals(figures: CoverageFigures): string {
  const tile = (className: string, label: string, figure: string, detail: string) =>
    `<div class="${className}"><div class="t">${label}</div><div class="n">${figure}</div><div class="small muted">${detail}</div></div>`;
  return `<section class="kpis coverage-tiles">
${tile('kpi lead', 'Scenario Coverage', `${pct(figures.scenarios)} ${pill(figures.status)}`, `Scenarios: UI ${pct(figures.ui)} · API ${pct(figures.api)}`)}
${tile('kpi', 'Screens', pct(figures.screens), `${figures.screens.covered} of ${figures.screens.total} reached`)}
${tile('kpi', 'Endpoints', pct(figures.endpoints), `${figures.endpoints.covered} of ${figures.endpoints.total} reached`)}</section>`;
}

const DEFAULT_RANGE: WindowDays = 7;
const dayLabel = (entry: CoverageHistoryEntry) => entry.date.slice(0, 10);
/** A signed whole number with a real minus sign: +16, −5, 0. */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

function ptsChange(pts: number | null): string {
  if (pts === null) return '<span>—</span>';
  const color = pts > 0 ? chartColor.pass : pts < 0 ? chartColor.fail : null;
  return color === null ? `<span>${signed(pts)} pts</span>` : `<span style="color:${color}">${signed(pts)} pts</span>`;
}

/**
 * A count before and after. When the window's baseline day predates the count, it starts from the
 * first day that has it, and says so; when that day is today, there's only today's figure.
 */
function countLine(label: string, counts: Counts | null, today: string): string {
  if (counts === null) return `<div class="small">${label} —</div>`;
  if (counts.since === today) return `<div class="small">${label} ${counts.to} <span class="muted">(first counted ${e(today)})</span></div>`;
  const since = counts.since === null ? '' : ` <span class="muted">since ${e(counts.since)}</span>`;
  return `<div class="small">${label} ${counts.from} → ${counts.to} (${signed(counts.to - counts.from)})${since}</div>`;
}

const percentOf = (entry: CoverageHistoryEntry) => (entry.scenarios === null ? '—' : `${Math.round(entry.scenarios * 100)}%`);

function windowColumn(daily: CoverageHistoryEntry[], days: WindowDays): string {
  const change = windowChange(daily, days);
  const title = `<h3>Last ${days} days</h3>`;
  if (change === null) return `<div>${title}<p class="placeholder small">No earlier measurement</p></div>`;
  const baseline = e(change.sinceFirst ? `since ${dayLabel(change.from)} (first)` : `vs ${dayLabel(change.from)}`);
  return `<div>${title}<div class="pts">${ptsChange(change.pts)}</div>
<div class="small">${percentOf(change.from)} → ${percentOf(change.to)}</div>
${countLine('Tests count', change.tests, dayLabel(change.to))}${countLine('Scenarios Count', change.owed, dayLabel(change.to))}
${change.note === null ? '' : `<div class="small muted">${e(change.note)}</div>`}<div class="small muted">${baseline}</div></div>`;
}

/** How scenario coverage moved over each window. Today's figure is the Scenario Coverage tile above. */
function trend(daily: CoverageHistoryEntry[]): string {
  return `<section class="card trend"><h2>Coverage Trend <span class="muted small">Scenario Coverage · All modules</span></h2><div class="trend-grid">
${WINDOWS.map((days) => windowColumn(daily, days)).join('\n')}</div></section>`;
}

interface Line {
  label: string;
  key: string;
  color: string;
  value: (entry: CoverageHistoryEntry) => number | null;
}

/**
 * The count graph's lines: the scenarios the catalog owes and the tests in the suite. Tests is the
 * ink colour, distinct in both themes.
 */
const COUNT_LINES: Line[] = [
  { label: 'Scenarios Count', key: 'count-scenarios', color: chartColor.series[2] ?? chartColor.inkSoft, value: (x) => x.scenariosOwed ?? null },
  { label: 'Tests count', key: 'count-tests', color: chartColor.ink, value: (x) => x.tests ?? null },
];

function panel(daily: CoverageHistoryEntry[], days: WindowDays, lines: Line[], label: string): string {
  const points = lastDays(daily, days);
  const chart = lineChart(lines.map((line) => ({ label: line.label, key: line.key, color: line.color, points: points.map(line.value) })),
    points.map(dayLabel), { label: `${label}, last ${days} days`, toggled: true, counts: true });
  return `<div data-panel="${days}"${days === DEFAULT_RANGE ? '' : ' hidden'}>${chart}</div>`;
}

/** One checkbox per line, with its colour, showing or hiding that line in every range. */
function seriesToggles(lines: Line[], label: string): string {
  const toggles = lines.map((line) =>
    `<label class="series-toggle"><input type="checkbox" data-toggle="${line.key}" checked><i style="background:${line.color}"></i>${line.label}</label>`);
  return `<div class="legend" role="group" aria-label="${label} lines">${toggles.join('')}</div>`;
}

/**
 * Suite Growth: the catalog's and the suite's size, one point per day, with a window switch
 * (7 days without script) and a checkbox per line.
 */
function suiteGrowth(daily: CoverageHistoryEntry[]): string {
  const title = 'Suite Growth';
  const buttons = WINDOWS.map((days) => `<button type="button" data-range="${days}" aria-pressed="${days === DEFAULT_RANGE}">${days} days</button>`).join('');
  return `<section class="card graph"><h2>${title} <span class="muted small">Scenarios Count · Tests count</span></h2><div class="filters" role="group" aria-label="${title} range">${buttons}</div>
${WINDOWS.map((days) => panel(daily, days, COUNT_LINES, title)).join('\n')}
${seriesToggles(COUNT_LINES, title)}</section>`;
}

/** A card's switch changes only its own card's graphs. */
const RANGE_SCRIPT = `
(function () {
  document.querySelectorAll('.card.graph').forEach(function (card) {
    var buttons = card.querySelectorAll('[data-range]');
    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        var range = button.getAttribute('data-range');
        buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
        card.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== range; });
      });
    });
  });
  document.querySelectorAll('[data-toggle]').forEach(function (box) {
    box.addEventListener('change', function () {
      var key = box.getAttribute('data-toggle');
      document.querySelectorAll('[data-series="' + key + '"]').forEach(function (g) { g.style.display = box.checked ? '' : 'none'; });
    });
  });
})();`;

function history(entries: CoverageHistoryEntry[]): string {
  if (entries.length === 0) return '<section class="card"><h2>Coverage Trend</h2><p class="placeholder">No history yet</p></section>';
  const daily = dailyPoints(entries);
  return `${trend(daily)}\n${suiteGrowth(daily)}`;
}

function itemList(title: string, items: ItemCoverage[]): string {
  if (items.length === 0) return '';
  const rows = items.map((item) => {
    const state = item.covered ? 'covered' : 'not covered';
    const rows = item.rows.length > 0 ? item.rows.map((r) => `<code>${e(r)}</code>`).join(' ') : '—';
    const tests = item.tests.length > 0 ? `<ul class="small">${item.tests.map((t) => `<li>${e(t)}</li>`).join('')}</ul>` : '';
    return `<tr><td><code>${e(item.id)}</code></td><td>${state}</td><td>${rows}${tests}</td></tr>`;
  }).join('');
  return `<h3>${title}</h3><table><thead><tr><th>Item</th><th>State</th><th>Rows and tests</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Highest scenario coverage first; a module with no catalog (no percent) last; ties keep the module list's order. */
const byScenarioCoverage = (a: CoverageReport['modules'][number], b: CoverageReport['modules'][number]) =>
  (percent(b.scenarios) ?? -1) - (percent(a.scenarios) ?? -1);

function modules(report: CoverageReport): string {
  const table = [...report.modules].sort(byScenarioCoverage).map((m) => `<tr><td>${e(m.name)}</td><td class="num">${cell(m.screens)}</td><td class="num">${cell(m.endpoints)}</td>
<td class="num">${cell(m.ui)}</td><td class="num">${cell(m.api)}</td><td class="num">${cell(m.scenarios)}</td><td>${pill(m.status)}</td></tr>`).join('');
  const details = report.modules.map((m) => `<details><summary><b>${e(m.name)}</b> · ${m.rows.covered} of ${m.rows.total} rows covered</summary>
${itemList('Screens', m.screenItems)}${itemList('Endpoints', m.endpointItems)}${m.screenItems.length + m.endpointItems.length === 0 ? '<p class="placeholder">No screens or endpoints</p>' : ''}</details>`).join('');
  return `<section class="card"><h2>Modules</h2><table><thead><tr><th>Module</th><th class="num">Screens</th><th class="num">Endpoints</th>
<th class="num">UI</th><th class="num">API</th><th class="num">Scenarios</th><th>Rating</th></tr></thead><tbody>${table}</tbody></table></section>
<section class="card"><h2>By module</h2>${details}</section>`;
}

const FLOW_COVERAGE: Record<CriticalFlowCoverage['state'], { label: string; pill: CoverageStatus }> = {
  covered: { label: 'Covered', pill: 'high' },
  blocked: { label: 'Blocked by a known bug', pill: 'moderate' },
  missing: { label: 'Not covered', pill: 'low' },
};

/**
 * The critical business paths (rows marked critical): how many are covered, each path with its
 * coverage, counted as a row's, and the outstanding ones (blocked by a known bug, or not covered),
 * each opening to its business risk. Left out for a report measured before flows were marked.
 */
function criticalCoverage(report: CoverageReport): string {
  const flows = report.critical;
  if (flows === undefined || flows.length === 0) return '';
  const covered = flows.filter((flow) => flow.state === 'covered').length;
  const blocked = flows.filter((flow) => flow.state === 'blocked').length;
  const missing = flows.filter((flow) => flow.state === 'missing').length;
  const facts = [`${Math.round((covered / flows.length) * 100)}% covered`, ...(blocked > 0 ? [`${blocked} blocked by a known bug`] : []), ...(missing > 0 ? [`${missing} not covered`] : [])];
  // A test is `<file>:<line> <describe> › <title>`; a report measured before names were added names a path by its first test.
  const titles = (flow: CriticalFlowCoverage) => flow.tests.map((test) => test.replace(/^\S+:\d+ /, '').split(' › ').pop() ?? test);
  const name = (flow: CriticalFlowCoverage) => flow.name ?? flowName(titles(flow), flow.behaviour);
  const rows = flows.map((flow) => {
    const state = FLOW_COVERAGE[flow.state];
    return `<tr data-flow="${e(flow.id)}"><td>${e(name(flow))}</td><td class="behaviour">${e(flow.behaviour)}</td><td class="status"><span class="pill ${state.pill}">${state.label}</span></td></tr>`;
  }).join('\n');
  const outstanding = flows.filter((flow) => flow.state !== 'covered');
  const risks = outstanding.length === 0 ? '' : `<div class="risks"><h3>Outstanding critical risk${outstanding.length === 1 ? '' : 's'} (${outstanding.length})</h3>${outstanding.map((flow) => {
    const state = FLOW_COVERAGE[flow.state];
    const next = flow.tests.length === 0 ? 'No test claims this path.' : `Tested by: ${titles(flow).map(e).join('; ')}`;
    return `<details class="risk"><summary><span class="pill ${state.pill}">${state.label}</span> ${e(name(flow))}</summary><p>${e(flow.risk)}</p><p class="small muted">${next}</p></details>`;
  }).join('')}</div>`;
  return `<section class="card critical"><h2>Critical business paths</h2>
<div class="paths-head"><div class="paths-stat"><div class="n">${covered}/${flows.length}</div><div class="l">Critical paths covered</div></div><ul class="paths-facts">${facts.map((fact) => `<li>${fact}</li>`).join('')}</ul></div>
<table class="flows"><thead><tr><th>Critical path</th><th>Behaviour</th><th class="status">Coverage</th></tr></thead><tbody>${rows}</tbody></table>${risks}</section>`;
}

export function renderCoveragePage(report: CoverageReport | null, entries: CoverageHistoryEntry[], links: { summary: string; regressions: string }): string {
  const body = report === null
    ? '<section class="card"><h1>Coverage Metrics</h1><p class="placeholder">Coverage not measured yet: the daily scheduled Regression on main measures it.</p></section>'
    : [
      `<section class="card"><h1>Coverage Metrics</h1><ul class="notes muted small"><li>Measured ${e(report.measuredAt.slice(0, 10))} at ${e(report.commit.slice(0, 7))}.</li>
<li>A screen or endpoint is reached when a covered scenario row names it.</li>
<li>Scenarios count the tests the catalog owes.</li>
<li>High: 80% and over · Moderate: 50–79% · Low: under 50%.</li></ul></section>`,
      totals(report.totals), modules(report), criticalCoverage(report), history(entries),
    ].join('\n');
  return renderLayout({
    title: 'Coverage Metrics',
    tabs: [{ label: 'Run summary', href: links.summary }, { label: 'Coverage Metrics', href: './', current: true }, { label: 'Regression runs', href: links.regressions }],
    body,
    script: report !== null && entries.length > 0 ? RANGE_SCRIPT : undefined,
  });
}
