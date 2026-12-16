/**
 * The coverage page: how much of each module's scenario catalog the suite covers, measured by the
 * daily scheduled Regression on main. Rules: docs/reporting.md.
 */
import { lineChart } from './charts';
import { dailyPoints, lastDays, windowChange, WINDOWS, type Counts, type WindowDays } from './coverage-trend';
import { percent, type CoverageFigures, type CoverageReport, type CoverageStatus, type ItemCoverage, type Ratio } from './coverage';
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
 * Label first, then the figure. The overall score is the scenarios figure, with the rating it
 * earns, so scenarios get no tile of their own.
 */
function totals(figures: CoverageFigures): string {
  const tile = (label: string, figure: string, detail: string) =>
    `<div class="kpi"><div class="t">${label}</div><div class="n">${figure}</div><div class="small muted">${detail}</div></div>`;
  return `<section class="kpis">
${tile('Screens', pct(figures.screens), `${figures.screens.covered} of ${figures.screens.total} reached`)}
${tile('Endpoints', pct(figures.endpoints), `${figures.endpoints.covered} of ${figures.endpoints.total} reached`)}
${tile('Overall Coverage Score', `${pct(figures.scenarios)} ${pill(figures.status)}`, `Scenarios: UI ${pct(figures.ui)} · API ${pct(figures.api)}`)}</section>`;
}

const DEFAULT_RANGE: WindowDays = 30;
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
${countLine('Tests', change.tests, dayLabel(change.to))}${countLine('Scenarios', change.owed, dayLabel(change.to))}
${change.note === null ? '' : `<div class="small muted">${e(change.note)}</div>`}<div class="small muted">${baseline}</div></div>`;
}

/** How scenario coverage moved over each window. Today's figure is the Overall Coverage Score tile above. */
function trend(daily: CoverageHistoryEntry[]): string {
  return `<section class="card trend"><h2>Coverage Trend <span class="muted small">Overall Coverage Score · All modules</span></h2><div class="trend-grid">
${WINDOWS.map((days) => windowColumn(daily, days)).join('\n')}</div></section>`;
}

interface Line {
  label: string;
  key: string;
  color: string;
  value: (entry: CoverageHistoryEntry) => number | null;
}

/** The percent graph's lines. */
const PERCENT_LINES: Line[] = [
  { label: 'Screens', key: 'screens', color: chartColor.series[0] ?? chartColor.inkSoft, value: (x) => x.screens },
  { label: 'Endpoints', key: 'endpoints', color: chartColor.series[1] ?? chartColor.inkSoft, value: (x) => x.endpoints },
  { label: 'Scenarios', key: 'scenarios', color: chartColor.series[2] ?? chartColor.inkSoft, value: (x) => x.scenarios },
];

/**
 * The count graph's lines: the scenarios the catalog owes and the tests in the suite.
 * Scenarios keeps its colour from the percent graph; Tests is the ink colour, distinct in both themes.
 */
const COUNT_LINES: Line[] = [
  { label: 'Scenarios', key: 'count-scenarios', color: chartColor.series[2] ?? chartColor.inkSoft, value: (x) => x.scenariosOwed ?? null },
  { label: 'Tests', key: 'count-tests', color: chartColor.ink, value: (x) => x.tests ?? null },
];

function panel(daily: CoverageHistoryEntry[], days: WindowDays, lines: Line[], label: string, counts: boolean): string {
  const points = lastDays(daily, days);
  const chart = lineChart(lines.map((line) => ({ label: line.label, key: line.key, color: line.color, points: points.map(line.value) })),
    points.map(dayLabel), { label: `${label}, last ${days} days`, toggled: true, counts });
  return `<div data-panel="${days}"${days === DEFAULT_RANGE ? '' : ' hidden'}>${chart}</div>`;
}

/** One checkbox per line, with its colour, showing or hiding that line in every range. */
function seriesToggles(lines: Line[], label: string): string {
  const toggles = lines.map((line) =>
    `<label class="series-toggle"><input type="checkbox" data-toggle="${line.key}" checked><i style="background:${line.color}"></i>${line.label}</label>`);
  return `<div class="legend" role="group" aria-label="${label} lines">${toggles.join('')}</div>`;
}

/**
 * A graph card, one point per day, with its own window switch (30 days without script) and a
 * checkbox per line.
 */
function graphCard(daily: CoverageHistoryEntry[], title: string, subtitle: string, intro: string, lines: Line[], counts: boolean): string {
  const buttons = WINDOWS.map((days) => `<button type="button" data-range="${days}" aria-pressed="${days === DEFAULT_RANGE}">${days} days</button>`).join('');
  return `<section class="card graph"><h2>${title} <span class="muted small">${subtitle}</span></h2><p class="graph-intro muted small">${intro}</p><div class="filters" role="group" aria-label="${title} range">${buttons}</div>
${WINDOWS.map((days) => panel(daily, days, lines, title, counts)).join('\n')}
${seriesToggles(lines, title)}</section>`;
}

const COVERAGE_INTRO = 'How much of eShop the suite reaches, day by day. <b>Screens</b> and <b>Endpoints</b>: the share of '
  + 'eShop\'s pages and API endpoints that at least one tested scenario uses. <b>Scenarios</b>: the share of the '
  + 'tests the catalog calls for that exist, the Overall Coverage Score.';

const GROWTH_INTRO = 'How the scenario catalog and the test suite grow. <b>Scenarios</b>: the tests the catalog '
  + 'calls for. <b>Tests</b>: every test the suite runs, whether it covers a scenario or not, counted as the run '
  + 'counts them: preflight and database checks included, a test generated in a loop once per value. One test can cover '
  + 'several scenarios, so the lines need not meet; when Scenarios climbs faster than tests are written for it, '
  + 'coverage drops with no test lost.';

/** Coverage in percent, then the catalog's and the suite's size: two cards. */
function overTime(daily: CoverageHistoryEntry[]): string {
  return `${graphCard(daily, 'Coverage Over Time', 'Screens · Endpoints · Scenarios', COVERAGE_INTRO, PERCENT_LINES, false)}
${graphCard(daily, 'Suite Growth', 'Scenarios owed · Tests', GROWTH_INTRO, COUNT_LINES, true)}`;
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
  if (entries.length === 0) return '<section class="card"><h2>Coverage Over Time</h2><p class="placeholder">No history yet</p></section>';
  const daily = dailyPoints(entries);
  return `${trend(daily)}\n${overTime(daily)}`;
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

export function renderCoveragePage(report: CoverageReport | null, entries: CoverageHistoryEntry[], links: { summary: string }): string {
  const body = report === null
    ? '<section class="card"><h1>Coverage Metrics</h1><p class="placeholder">Coverage not measured yet: the daily scheduled Regression on main measures it.</p></section>'
    : [
      `<section class="card"><h1>Coverage Metrics</h1><ul class="notes muted small"><li>Measured ${e(report.measuredAt.slice(0, 10))} at ${e(report.commit.slice(0, 7))}.</li>
<li>A screen or endpoint is reached when a covered scenario row names it.</li>
<li>Scenarios count the tests the catalog owes.</li>
<li>High: 80% and over · Moderate: 50–79% · Low: under 50%.</li></ul></section>`,
      totals(report.totals), history(entries), modules(report),
    ].join('\n');
  return renderLayout({
    title: 'Coverage Metrics',
    tabs: [{ label: 'Run summary', href: links.summary }, { label: 'Coverage Metrics', href: './', current: true }],
    body,
    script: report !== null && entries.length > 0 ? RANGE_SCRIPT : undefined,
  });
}
