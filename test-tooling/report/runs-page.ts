/**
 * The Regression runs page: every complete run on main in the summary history, newest first, with
 * its readiness, health and numbers. Rebuilt by each run that adds to history. Rules:
 * docs/reporting.md.
 */
import { trendChart } from './charts';
import type { SummaryHistoryEntry } from './history';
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

/** `rows` oldest first, as history keeps them; the table lists them newest first. */
export function renderRunsPage(rows: RunRow[], links: { summary: string; coverage: string; triage: string; bugs: string; keepDays: number }): string {
  const intro = `<section class="card"><h1>Regression runs</h1><p class="muted small">Every complete Regression run on main, newest first.
Ready: no new failures. Health counts known eShop bugs as failures. A run's summary stays published for ${links.keepDays} days; its Actions run is always linked.</p></section>`;
  const body = rows.length === 0
    ? `${intro}<section class="card"><p class="placeholder">No runs yet</p></section>`
    : `${intro}<section class="card"><h2>Health of every run</h2>${trendChart(rows.map((row) => row.entry), Math.max(800, rows.length * 10))}</section>
<section class="card"><table><thead><tr><th>Date</th><th>Readiness</th><th class="num">Health</th><th class="num">Total</th><th class="num">Passed</th>
<th class="num">Failed</th><th class="num">Known bugs</th><th class="num">Skipped</th><th class="num">Duration</th><th>Commit</th><th>Links</th></tr></thead>
<tbody>${[...rows].reverse().map(runRow).join('\n')}</tbody></table></section>`;
  return renderLayout({
    title: 'Regression runs',
    tabs: [{ label: 'Run summary', href: links.summary }, { label: 'Coverage Metrics', href: links.coverage }, { label: 'Regression runs', href: './', current: true }, { label: 'Loop B triage', href: links.triage }, { label: 'Bugs', href: links.bugs }],
    body,
  });
}
