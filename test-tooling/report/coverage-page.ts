/**
 * The coverage page: how much of each module's scenario catalog the suite covers, measured by the
 * daily scheduled Regression on main. Rules: docs/reporting.md.
 */
import { lineChart } from './charts';
import { percent, type CoverageFigures, type CoverageReport, type CoverageStatus, type ItemCoverage, type Ratio } from './coverage';
import type { CoverageHistoryEntry } from './history';
import { escapeHtml, renderLayout } from './html';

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

function history(entries: CoverageHistoryEntry[]): string {
  if (entries.length === 0) return '<section class="card"><h2>Over time</h2><p class="placeholder">No history yet</p></section>';
  const labels = entries.map((entry) => entry.date.slice(0, 10));
  return `<section class="card"><h2>Over time</h2>${lineChart([
    { label: 'Screens', points: entries.map((x) => x.screens) },
    { label: 'Endpoints', points: entries.map((x) => x.endpoints) },
    { label: 'Scenarios', points: entries.map((x) => x.scenarios) },
  ], labels)}</section>`;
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
  });
}
