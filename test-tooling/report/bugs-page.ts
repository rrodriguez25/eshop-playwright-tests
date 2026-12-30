/**
 * The Bugs page: every eShop bug the suite tracks (`data/bugs.json`), newest first, with what found
 * it and, once fixed, when, by whom and with which change; once obsolete (eShop removed the behaviour
 * before it was fixed), when and which change removed it. It also says how far the fork's `main`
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

/** A change as a link (https only): `PR #n` for a pull request, `commit abc1234` for a commit. */
function changeLink(url: string | undefined): string {
  if (url === undefined) return '';
  if (!url.startsWith('https://')) return `<span class="muted">${e(url)}</span>`;
  const pr = url.match(/\/pull\/(\d+)\/?$/);
  const commit = url.match(/\/commit\/([0-9a-f]{7,40})\/?$/i);
  const label = pr ? `PR #${pr[1]}` : commit?.[1] ? `commit ${commit[1].slice(0, 7)}` : 'link';
  return `<a href="${e(url)}">${e(label)}</a>`;
}

/** The fix, or for an obsolete bug the change that removed the behaviour. */
function fixCell(bug: BugEntry): string {
  return bug.status === 'obsolete' ? `removed in ${changeLink(bug.removedBy)}` : changeLink(bug.fix);
}

const PRIORITIES = ['high', 'medium', 'low'] as const;

/** Each priority's chevrons: two up for high, one up for medium, one down for low. */
const CHEVRONS: Record<(typeof PRIORITIES)[number], { direction: 'up' | 'down'; strokes: string[] }> = {
  high: { direction: 'up', strokes: ['4,8 8,4 12,8', '4,13 8,9 12,13'] },
  medium: { direction: 'up', strokes: ['4,10 8,6 12,10'] },
  low: { direction: 'down', strokes: ['4,6 8,10 12,6'] },
};

/** A priority's arrow, drawn as SVG so it looks the same in every font; the word beside it carries the meaning. */
function arrow(priority: (typeof PRIORITIES)[number]): string {
  const { direction, strokes } = CHEVRONS[priority];
  const lines = strokes.map((points) => `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return `<svg class="arrow ${direction}" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">${lines}</svg>`;
}
const STATUSES = ['open', 'fixed', 'obsolete'] as const;
/** The step that logged a bug, as the page names it. */
const FOUND_LABEL = { mining: 'Mining', writing: 'Writing', triage: 'Loop B triage', manual: 'Manual' } as const;
const capital = (word: string) => `${word[0]?.toUpperCase() ?? ''}${word.slice(1)}`;
/** An id as the page shows it: `assistant-bot` → Assistant bot, `issue-fixer` → Issue fixer. */
const label = (id: string) => capital(id.replaceAll('-', ' '));

/** The title, cut to two lines until opened; Expected, Actual and Source inside. */
function bugCell(bug: BugEntry): string {
  const details = (['expected', 'actual', 'source'] as const)
    .flatMap((field) => (bug[field] === undefined ? [] : [`<div class="small"><span class="muted">${capital(field)}:</span> ${e(bug[field] ?? '')}</div>`]));
  const title = `<span class="clamp" title="${e(bug.title)}">${e(bug.title)}</span>`;
  return details.length === 0 ? title : `<details><summary>${title}</summary>${details.join('')}</details>`;
}

function row([id, bug]: [string, BugEntry]): string {
  const found = id.slice('issue-'.length, 'issue-YYYY-MM-DD'.length);
  const nowrap = (cell: string) => `<td class="nowrap">${cell}</td>`;
  const cells = [
    nowrap(found),
    `<td class="bug">${bugCell(bug)}</td>`,
    nowrap(e(label(bug.module ?? ''))),
    `<td class="nowrap priority ${bug.priority}">${arrow(bug.priority)}${capital(bug.priority)}</td>`,
    nowrap(bug.found === undefined ? '<span class="muted">not recorded</span>' : FOUND_LABEL[bug.found]),
    `<td><span class="pill status-${bug.status}">${capital(bug.status)}</span></td>`,
    nowrap(bug.fixedOn ?? bug.obsoleteOn ?? ''),
    nowrap(bug.fixedBy === undefined ? '' : e(label(bug.fixedBy))),
    nowrap(fixCell(bug)),
  ];
  return `<tr data-bug="${e(id)}" data-status="${bug.status}" data-module="${e(bug.module ?? '')}" data-priority="${bug.priority}" class="status-${bug.status}">${cells.join('')}</tr>`;
}

/** Quick filters (open bugs, by priority) and the Status and Module lists, over the rows' data attributes. */
const FILTER_SCRIPT = `
(function () {
  var table = document.querySelector('[data-bugs]');
  if (!table) return;
  var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr[data-bug]'));
  var status = document.querySelector('[data-bug-list="status"]');
  var moduleList = document.querySelector('[data-bug-list="module"]');
  var buttons = document.querySelectorAll('[data-priority-filter]');
  var shown = document.querySelector('[data-bugs-shown]');
  var empty = table.querySelector('[data-bugs-empty]');
  var priority = 'all';
  function apply() {
    var count = 0;
    rows.forEach(function (row) {
      var keep = (!status.value || row.getAttribute('data-status') === status.value)
        && (!moduleList.value || row.getAttribute('data-module') === moduleList.value)
        && (priority === 'all' || row.getAttribute('data-priority') === priority);
      row.hidden = !keep;
      if (keep) count++;
    });
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(status.value === 'open' && b.getAttribute('data-priority-filter') === priority));
    });
    shown.textContent = 'Showing ' + count + ' of ' + rows.length;
    empty.hidden = count > 0;
  }
  buttons.forEach(function (b) {
    b.addEventListener('click', function () { status.value = 'open'; priority = b.getAttribute('data-priority-filter'); apply(); });
  });
  status.addEventListener('change', function () { priority = 'all'; apply(); });
  moduleList.addEventListener('change', apply);
  apply();
})();`;

export function renderBugsPage(bugs: Record<string, BugEntry>, drift: EshopDrift, links: { summary: string; coverage: string; regressions: string; triage: string }): string {
  const entries = Object.entries(bugs);
  const count = (keep: (bug: BugEntry) => boolean) => entries.filter(([, bug]) => keep(bug)).length;
  const fixed = count((bug) => bug.status === 'fixed');
  const obsolete = count((bug) => bug.status === 'obsolete');
  const unrecorded = count((bug) => bug.found === undefined);
  const outstanding = count((bug) => bug.status === 'open');
  const foundBy = [...(Object.keys(FOUND_LABEL) as (keyof typeof FOUND_LABEL)[]).map((step) => `${count((bug) => bug.found === step)} ${FOUND_LABEL[step]}`),
    ...(unrecorded > 0 ? [`${unrecorded} not recorded`] : [])].join(' · ');
  const status = [`Outstanding: ${outstanding}`, `Fixed: ${fixed}`, ...(obsolete > 0 ? [`Obsolete: ${obsolete}`] : [])].join(' · ');

  const intro = `<section class="card"><h1>Bugs</h1><p>${entries.length} tracked by the suite</p>
<p class="small">Found by: ${foundBy}<br>${status}</p>
<p class="muted small">Every eShop bug the suite logged, newest first. Found by: the step that logged it (mining scenarios, writing a test, Loop B triaging a failed run, or a person logging it by hand). Fixed by: the issue fixer, or a developer (anyone else, upstream included). Obsolete: eShop removed the behaviour before the bug was fixed; Closed on and Change say when and which change removed it. ${driftNote(drift)}</p></section>`;
  const quick = [['all', 'All open', outstanding] as const, ...PRIORITIES.map((priority) => [priority, `${arrow(priority)}${capital(priority)}`, count((bug) => bug.status === 'open' && bug.priority === priority)] as const)]
    .map(([id, label, n]) => `<button type="button" class="chip ${id}" data-priority-filter="${id}" aria-pressed="false">${label} <span class="n">${n}</span></button>`).join('');
  const option = (value: string, label: string) => `<option value="${e(value)}">${e(label)}</option>`;
  const statuses = STATUSES.filter((value) => count((bug) => bug.status === value) > 0);
  const modules = [...new Set(entries.flatMap(([, bug]) => (bug.module === undefined ? [] : [bug.module])))].sort();
  const tools = `<div class="filters" role="group" aria-label="Quick filters">${quick}</div>
<div class="table-tools"><select data-bug-list="status" aria-label="Status">${option('', 'All statuses')}${statuses.map((value) => option(value, capital(value))).join('')}</select>
<select data-bug-list="module" aria-label="Module">${option('', 'All modules')}${modules.map((value) => option(value, label(value))).join('')}</select>
<span class="muted small" data-bugs-shown></span></div>`;
  // Ids start with the date found, so sorting them newest first is by date, then by id.
  const newestFirst = [...entries].sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
  const table = entries.length === 0
    ? '<section class="card"><p class="placeholder">No bug found yet</p></section>'
    : `<section class="card">${tools}<table class="bugs" data-bugs><thead><tr><th>Found</th><th>Bug</th><th>Module</th><th>Priority</th><th>Found by</th><th>Status</th><th>Closed on</th><th>Fixed by</th><th>Change</th></tr></thead>
<tbody>${newestFirst.map(row).join('\n')}
<tr data-bugs-empty hidden><td colspan="9" class="placeholder">No bug matches these filters</td></tr></tbody></table></section>`;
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
    script: FILTER_SCRIPT,
  });
}
