/**
 * The Bugs page: every eShop bug the suite found (`data/bugs.json`), newest first, with what found
 * it and, once fixed, when, by whom and with which change. It also says how far the fork's `main`
 * is ahead of the eShop commit the suite tests. Built by a Regression run on main. Rules:
 * docs/reporting.md, docs/playwright-conventions.md §9.
 */
import type { BugEntry } from '../bugs/bug-list';
import { escapeHtml, renderLayout } from './html';

const e = escapeHtml;

/** The eShop commit the suite tests, and how many commits the fork's `main` has past it (null: unknown). */
export interface EshopDrift {
  ref: string;
  mainAhead: number | null;
}

/** `ESHOP_REF`, and `ESHOP_MAIN_AHEAD` (written by the workflow's drift step) when it is a whole number. */
export function parseDrift(env: NodeJS.ProcessEnv): EshopDrift {
  const ahead = env.ESHOP_MAIN_AHEAD;
  const mainAhead = ahead !== undefined && /^\d+$/.test(ahead) ? Number(ahead) : null;
  return { ref: env.ESHOP_REF || 'unknown', mainAhead };
}

function driftNote(drift: EshopDrift): string {
  const ref = `<code>${e(drift.ref.slice(0, 7))}</code>`;
  if (drift.mainAhead === null) return `Tested eShop: ${ref}; couldn't check how far the fork's <code>main</code> is ahead.`;
  if (drift.mainAhead === 0) return `Tested eShop: ${ref}, the fork's <code>main</code>.`;
  const commits = drift.mainAhead === 1 ? '1 commit' : `${drift.mainAhead} commits`;
  return `Tested eShop: ${ref}; the fork's <code>main</code> is ${commits} ahead. Catch up after a fork sync (docs/seeded-faults.md, "When ESHOP_REF moves").`;
}

/** The fix as a link (https only): `PR #n` for a pull request, `commit abc1234` for a commit. */
function fixCell(fix: string | undefined): string {
  if (fix === undefined) return '';
  if (!fix.startsWith('https://')) return `<span class="muted">${e(fix)}</span>`;
  const pr = fix.match(/\/pull\/(\d+)\/?$/);
  const commit = fix.match(/\/commit\/([0-9a-f]{7,40})\/?$/i);
  const label = pr ? `PR #${pr[1]}` : commit?.[1] ? `commit ${commit[1].slice(0, 7)}` : 'link';
  return `<a href="${e(fix)}">${e(label)}</a>`;
}

function bugCell(bug: BugEntry): string {
  const details = (['expected', 'actual', 'source'] as const)
    .flatMap((field) => (bug[field] === undefined ? [] : [`<div class="small"><span class="muted">${field[0]?.toUpperCase()}${field.slice(1)}:</span> ${e(bug[field] ?? '')}</div>`]));
  return details.length === 0 ? e(bug.title) : `<details><summary>${e(bug.title)}</summary>${details.join('')}</details>`;
}

function row([id, bug]: [string, BugEntry]): string {
  const found = id.slice('issue-'.length, 'issue-YYYY-MM-DD'.length);
  const cells = [found, bugCell(bug), e(bug.module ?? ''), bug.priority, bug.found ?? '<span class="muted">not recorded</span>', bug.status, bug.fixedOn ?? '', bug.fixedBy ?? '', fixCell(bug.fix)];
  return `<tr data-bug="${e(id)}">${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
}

export function renderBugsPage(bugs: Record<string, BugEntry>, drift: EshopDrift, links: { summary: string; coverage: string; regressions: string; triage: string }): string {
  const entries = Object.entries(bugs);
  const count = (keep: (bug: BugEntry) => boolean) => entries.filter(([, bug]) => keep(bug)).length;
  const fixed = count((bug) => bug.status === 'fixed');
  const unrecorded = count((bug) => bug.found === undefined);
  const foundBy = [...(['mining', 'writing', 'triage'] as const).map((step) => `${count((bug) => bug.found === step)} ${step}`),
    ...(unrecorded > 0 ? [`${unrecorded} not recorded`] : [])].join(' · ');
  const open = (['high', 'medium', 'low'] as const).map((priority) => `${count((bug) => bug.status === 'open' && bug.priority === priority)} ${priority}`).join(' · ');

  const intro = `<section class="card"><h1>Bugs</h1><p>${entries.length} found by the suite, ${fixed} fixed</p>
<p class="small">Found by: ${foundBy}<br>Open: ${open}</p>
<p class="muted small">Every eShop bug the suite logged, newest first. Found by: the step that logged it (mining scenarios, writing a test, or Loop B triaging a failed run). Fixed by: the issue fixer, or a developer (anyone else, upstream included). ${driftNote(drift)}</p></section>`;
  // Ids start with the date found, so sorting them newest first is by date, then by id.
  const newestFirst = [...entries].sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  const table = entries.length === 0
    ? '<section class="card"><p class="placeholder">No bug found yet</p></section>'
    : `<section class="card"><table><thead><tr><th>Found</th><th>Bug</th><th>Module</th><th>Priority</th><th>Found by</th><th>Status</th><th>Fixed on</th><th>Fixed by</th><th>Fix</th></tr></thead>
<tbody>${newestFirst.map(row).join('\n')}</tbody></table></section>`;
  return renderLayout({
    title: 'Bugs',
    tabs: [
      { label: 'Run summary', href: links.summary },
      { label: 'Coverage Metrics', href: links.coverage },
      { label: 'Regression runs', href: links.regressions },
      { label: 'Loop B triage', href: links.triage },
      { label: 'Bugs', href: './', current: true },
    ],
    body: intro + table,
  });
}
