/**
 * The Regression runs page: every run on main in the summary history, newest first, with its
 * readiness, health and numbers, and among them each INCOMPLETE run with its reasons. Only complete
 * runs are in the health chart. Rebuilt by each run on main that adds to either history. Rules:
 * docs/reporting.md.
 */
import { trendChart } from './charts';
import type { IncompleteRunEntry, SummaryHistoryEntry } from './history';
import { escapeHtml, formatDuration, renderLayout } from './html';
import { formatRate } from './verdict';

const e = escapeHtml;

/** A run from history, with its summary page's address while the run's folder is still published. */
export interface RunRow {
  entry: SummaryHistoryEntry;
  summaryHref: string | null;
}

function runRow({ entry, summaryHref }: RunRow): string {
  const c = entry.counts;
  const ready = entry.verdict === 'READY';
  const flaky = c.flaky > 0 ? ` <span class="muted small">(${c.flaky} flaky)</span>` : '';
  const actions = `<a href="${e(entry.runUrl)}">Actions</a>`;
  const links = summaryHref === null ? actions : `<a href="${e(summaryHref)}">summary</a> · ${actions}`;
  return `<tr data-run="${e(entry.runId)}"><td>${e(entry.date.slice(0, 10))}</td><td><span class="pill ${ready ? 'ready' : 'blocked'}">${ready ? 'Ready' : 'Blocked'}</span></td>`
    + `<td class="num">${formatRate(entry.health)}</td><td class="num">${c.total}</td><td class="num">${c.passed}</td><td class="num">${c.failed}${flaky}</td>`
    + `<td class="num">${c.knownBugs}</td><td class="num">${c.skipped}</td><td class="num">${formatDuration(entry.durationMs)}</td>`
    + `<td><code>${e(entry.commit.slice(0, 7))}</code></td><td>${links}</td></tr>`;
}

/** An INCOMPLETE run, with its summary page's address while the run's folder is still published. */
export interface IncompleteRow {
  entry: IncompleteRunEntry;
  summaryHref: string | null;
}

function incompleteRow({ entry, summaryHref }: IncompleteRow): string {
  const c = entry.counts;
  const actions = `<a href="${e(entry.runUrl)}">Actions</a>`;
  const links = summaryHref === null ? actions : `<a href="${e(summaryHref)}">summary</a> · ${actions}`;
  const reasons = entry.reasons.length === 0 ? '' : `<div class="muted small">${entry.reasons.map(e).join('<br>')}</div>`;
  // No health: the run didn't test what it should, so its figure says nothing about eShop.
  return `<tr data-run="${e(entry.runId)}"><td>${e(entry.date.slice(0, 10))}</td><td><span class="pill incomplete">Incomplete</span>${reasons}</td>`
    + `<td class="num">—</td><td class="num">${c.total}</td><td class="num">${c.passed}</td><td class="num">${c.failed}</td>`
    + `<td class="num">${c.knownBugs}</td><td class="num">${c.skipped}</td><td class="num">${formatDuration(entry.durationMs)}</td>`
    + `<td><code>${e(entry.commit.slice(0, 7))}</code></td><td>${links}</td></tr>`;
}

/**
 * `rows` and `incomplete` oldest first, as history keeps them; the table lists both together,
 * newest first. The health chart has the complete runs only.
 */
export function renderRunsPage(rows: RunRow[], links: { summary: string; coverage: string; triage: string; bugs: string; keepDays: number }, incomplete: IncompleteRow[] = []): string {
  const intro = `<section class="card"><h1>Regression runs</h1><p class="muted small">Every Regression run on main, newest first.
Ready: no new failures. Health counts known eShop bugs as failures. Incomplete: the run didn't test everything (the reasons are under it), so it has no health and stays out of the chart, the trend and the badge.
A run's summary stays published for ${links.keepDays} days; its Actions run is always linked.</p></section>`;
  const table = [
    ...rows.map((row) => ({ date: row.entry.date, html: runRow(row) })),
    ...incomplete.map((row) => ({ date: row.entry.date, html: incompleteRow(row) })),
  ].sort((a, b) => b.date.localeCompare(a.date)).map((row) => row.html).join('\n');
  const chart = rows.length === 0 ? ''
    : `<section class="card"><h2>Health of every complete run</h2>${trendChart(rows.map((row) => row.entry), Math.max(800, rows.length * 10))}</section>\n`;
  const body = rows.length + incomplete.length === 0
    ? `${intro}<section class="card"><p class="placeholder">No runs yet</p></section>`
    : `${intro}${chart}<section class="card"><table><thead><tr><th>Date</th><th>Readiness</th><th class="num">Health</th><th class="num">Total</th><th class="num">Passed</th>
<th class="num">Failed</th><th class="num">Known bugs</th><th class="num">Skipped</th><th class="num">Duration</th><th>Commit</th><th>Links</th></tr></thead>
<tbody>${table}</tbody></table></section>`;
  return renderLayout({
    title: 'Regression runs',
    tabs: [{ label: 'Run summary', href: links.summary }, { label: 'Coverage Metrics', href: links.coverage }, { label: 'Regression runs', href: './', current: true }, { label: 'Loop B triage', href: links.triage }, { label: 'Bugs', href: links.bugs }],
    body,
  });
}
