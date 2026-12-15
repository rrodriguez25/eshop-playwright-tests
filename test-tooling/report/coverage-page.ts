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

function totals(figures: CoverageFigures): string {
  const tile = (label: string, ratio: Ratio, detail: string) =>
    `<div class="kpi"><div class="n">${pct(ratio)}</div><div class="l">${label}</div><div class="small muted">${detail}</div></div>`;
  return `<section class="kpis">
${tile('Screens', figures.screens, `${figures.screens.covered} of ${figures.screens.total} reached`)}
${tile('Endpoints', figures.endpoints, `${figures.endpoints.covered} of ${figures.endpoints.total} reached`)}
${tile('Scenarios', figures.scenarios, `UI ${pct(figures.ui)} · API ${pct(figures.api)}`)}
<div class="kpi"><div class="n">${pill(figures.status)}</div><div class="l">Overall</div></div></section>`;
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

function countLine(label: string, counts: Counts | null): string {
  return counts === null
    ? `<div class="small">${label} —</div>`
    : `<div class="small">${label} ${counts.from} → ${counts.to} (${signed(counts.to - counts.from)})</div>`;
}

function windowColumn(daily: CoverageHistoryEntry[], days: WindowDays): string {
  const change = windowChange(daily, days);
  const title = `<h3>Last ${days} days</h3>`;
  if (change === null) return `<div>${title}<p class="placeholder small">No earlier measurement</p></div>`;
  const baseline = e(change.sinceFirst ? `since ${dayLabel(change.from)} (first)` : `vs ${dayLabel(change.from)}`);
  return `<div>${title}<div class="pts">${ptsChange(change.pts)}</div>
${countLine('Covered', change.covered)}${countLine('Owed', change.owed)}
${change.note === null ? '' : `<div class="small muted">${e(change.note)}</div>`}<div class="small muted">${baseline}</div></div>`;
}

/** Today's scenario coverage and how it moved over each window. */
function trend(daily: CoverageHistoryEntry[]): string {
  const today = daily.at(-1);
  const value = today?.scenarios ?? null;
  return `<section class="card trend"><div class="trend-grid">
<div><h2>Scenario coverage</h2><div class="muted small">All modules</div><div class="n">${value === null ? '—' : `${Math.round(value * 100)}%`}</div></div>
${WINDOWS.map((days) => windowColumn(daily, days)).join('\n')}</div></section>`;
}

function panel(daily: CoverageHistoryEntry[], days: WindowDays): string {
  const points = lastDays(daily, days);
  const labels = points.map(dayLabel);
  const owedMax = Math.max(0, ...points.map((x) => x.scenariosOwed ?? 0));
  const count = (key: 'scenariosCovered' | 'scenariosOwed') => points.map((x) => x[key] ?? null);
  const percents = lineChart([
    { label: 'Screens', points: points.map((x) => x.screens) },
    { label: 'Endpoints', points: points.map((x) => x.endpoints) },
    { label: 'Scenarios', points: points.map((x) => x.scenarios) },
  ], labels, { label: `Coverage, last ${days} days` });
  const counts = lineChart([
    { label: 'Covered', points: count('scenariosCovered') },
    { label: 'Owed', points: count('scenariosOwed') },
  ], labels, { max: owedMax || 1, format: (v) => String(Math.round(v)), label: `Scenarios covered and owed, last ${days} days` });
  return `<div data-panel="${days}"${days === DEFAULT_RANGE ? '' : ' hidden'}>${percents}<h3 style="margin-top:18px">Scenarios covered and owed</h3>${counts}</div>`;
}

/** The graph, one point per day, with a switch between the windows; 30 days without script. */
function overTime(daily: CoverageHistoryEntry[]): string {
  const buttons = WINDOWS.map((days) => `<button type="button" data-range="${days}" aria-pressed="${days === DEFAULT_RANGE}">${days} days</button>`).join('');
  return `<section class="card"><h2>Over time</h2><div class="filters" role="group" aria-label="Range">${buttons}</div>
${WINDOWS.map((days) => panel(daily, days)).join('\n')}</section>`;
}

const RANGE_SCRIPT = `
(function () {
  var buttons = document.querySelectorAll('[data-range]');
  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      var range = button.getAttribute('data-range');
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
      document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== range; });
    });
  });
})();`;

function history(entries: CoverageHistoryEntry[]): string {
  if (entries.length === 0) return '<section class="card"><h2>Over time</h2><p class="placeholder">No history yet</p></section>';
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

function modules(report: CoverageReport): string {
  const table = report.modules.map((m) => `<tr><td>${e(m.name)}</td><td class="num">${cell(m.screens)}</td><td class="num">${cell(m.endpoints)}</td>
<td class="num">${cell(m.ui)}</td><td class="num">${cell(m.api)}</td><td class="num">${cell(m.scenarios)}</td><td>${pill(m.status)}</td></tr>`).join('');
  const details = report.modules.map((m) => `<details><summary><b>${e(m.name)}</b> · ${m.rows.covered} of ${m.rows.total} rows covered</summary>
${itemList('Screens', m.screenItems)}${itemList('Endpoints', m.endpointItems)}${m.screenItems.length + m.endpointItems.length === 0 ? '<p class="placeholder">No screens or endpoints</p>' : ''}</details>`).join('');
  return `<section class="card"><h2>Modules</h2><table><thead><tr><th>Module</th><th class="num">Screens</th><th class="num">Endpoints</th>
<th class="num">UI</th><th class="num">API</th><th class="num">Scenarios</th><th>Status</th></tr></thead><tbody>${table}</tbody></table></section>
<section class="card"><h2>By module</h2>${details}</section>`;
}

export function renderCoveragePage(report: CoverageReport | null, entries: CoverageHistoryEntry[], links: { summary: string }): string {
  const body = report === null
    ? '<section class="card"><h1>Coverage</h1><p class="placeholder">Coverage not measured yet: the daily scheduled Regression on main measures it.</p></section>'
    : [
      `<section class="card"><h1>Coverage</h1><ul class="notes muted small"><li>Measured ${e(report.measuredAt.slice(0, 10))} at ${e(report.commit.slice(0, 7))}.</li>
<li>A screen or endpoint is reached when a covered scenario row names it.</li>
<li>Scenarios count the UI and API tests the catalog owes.</li>
<li>High: 80% and over · Moderate: 50–79% · Low: under 50%.</li></ul></section>`,
      totals(report.totals), history(entries), modules(report),
    ].join('\n');
  return renderLayout({
    title: 'Coverage',
    tabs: [{ label: 'Run summary', href: links.summary }, { label: 'Coverage', href: './', current: true }],
    body,
    script: report !== null && entries.length > 0 ? RANGE_SCRIPT : undefined,
  });
}
