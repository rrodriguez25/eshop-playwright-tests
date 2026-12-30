import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BugEntry } from '../bugs/bug-list';
import { parseDrift, renderBugsPage, type EshopDrift } from './bugs-page';

const LINKS = { summary: '../latest/summary/', coverage: '../coverage/', regressions: '../regressions/', triage: '../triage/' };
const REF = 'ab10e4c68fd26369578ebfb3fd1ccf3b867d0444';
const ON_MAIN: EshopDrift = { ref: REF, mainAhead: 0 };
const PR = 'https://github.com/rrodriguez25/eShop/pull/1';

const bugs: Record<string, BugEntry> = {
  'issue-2026-11-25-49350': { title: 'Missing item gives an empty 404', priority: 'medium', status: 'open', module: 'item', found: 'mining' },
  'issue-2026-12-03-23858': { title: 'Any user reads any order', priority: 'high', status: 'fixed', module: 'ordering', found: 'writing', fixedOn: '2027-01-05', fixedBy: 'issue-fixer', fix: PR },
  'issue-2026-11-30-24324': { title: 'Deleted product hangs pages', priority: 'high', status: 'open', module: 'basket', found: 'writing' },
  'issue-2026-12-22-55742': { title: 'Line total is wrong', priority: 'low', status: 'open', module: 'basket', found: 'triage' },
};

const REMOVED_BY = 'https://github.com/dotnet/eShop/commit/669682e724306a48f6c6ec4c8afea941658bf3a7';
const withObsolete: Record<string, BugEntry> = {
  ...bugs,
  'issue-2026-12-02-05007': { title: 'Card checks answer 200', priority: 'medium', status: 'obsolete', module: 'ordering', found: 'writing', obsoleteOn: '2026-12-29', removedBy: REMOVED_BY },
};

const text = (html: string) => html.replace(/<\/?(code|a|span)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('Bugs page - The header counts the bugs tracked, found by each step, outstanding and fixed', () => {
  const page = text(renderBugsPage(bugs, ON_MAIN, LINKS));

  assert.match(page, /4 tracked by the suite/);
  assert.match(page, /Found by: 1 Mining · 2 Writing · 1 Loop B triage · 0 Manual(?! ·)/);
  assert.match(page, /Outstanding: 3 · Fixed: 1(?! ·)/);
});

test('Bugs page - A bug a person logged by hand counts as manual', () => {
  const page = text(renderBugsPage({ ...bugs, 'issue-2026-12-30-00001': { title: 'Seen by hand', priority: 'low', status: 'open', found: 'manual' } }, ON_MAIN, LINKS));

  assert.match(page, /Found by: 1 Mining · 2 Writing · 1 Loop B triage · 1 Manual/);
});

test('Bugs page - The quick filters count open bugs in all and by priority', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const button = (priority: string) => text(html.match(new RegExp(`<button[^>]*data-priority-filter="${priority}"[^>]*>.*?</button>`, 's'))?.[0] ?? '');

  assert.match(button('all'), /All open 3/);
  assert.match(button('high'), /High 1/);
  assert.match(button('medium'), /Medium 1/);
  assert.match(button('low'), /Low 1/);
});

test('Bugs page - The Status and Module lists offer each value the bugs have', () => {
  const html = renderBugsPage(withObsolete, ON_MAIN, LINKS);
  const options = (list: string) => [...(html.match(new RegExp(`<select data-bug-list="${list}"[^>]*>(.*?)</select>`, 's'))?.[1] ?? '').matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]);

  assert.deepEqual(options('status'), ['', 'open', 'fixed', 'obsolete']);
  assert.deepEqual(options('module'), ['', 'basket', 'item', 'ordering']);
});

test('Bugs page - Each row carries its status, module and priority for the filters', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);

  assert.match(html, /<tr data-bug="issue-2026-12-03-23858" data-status="fixed" data-module="ordering" data-priority="high" class="status-fixed">/);
});

test('Bugs page - Dates and who fixed it stay on one line', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const row = html.match(/<tr data-bug="issue-2026-12-03-23858".*?<\/tr>/s)?.[0] ?? '';

  assert.match(row, /<td class="nowrap">2026-12-03<\/td>/);
  assert.match(row, /<td class="nowrap">2027-01-05<\/td>/);
  assert.match(row, /<td class="nowrap">Issue fixer<\/td>/);
});

test('Bugs page - A bug without found is counted as not recorded', () => {
  const page = text(renderBugsPage({ ...bugs, 'issue-2026-12-23-00001': { title: 'Old', priority: 'low', status: 'open' } }, ON_MAIN, LINKS));

  assert.match(page, /Found by: 1 Mining · 2 Writing · 1 Loop B triage · 0 Manual · 1 not recorded/);
});

test('Bugs page - Lists bugs newest first by the date in their id', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const order = [...html.matchAll(/<tr data-bug="([^"]+)"/g)].map((m) => m[1]);

  assert.deepEqual(order, ['issue-2026-12-22-55742', 'issue-2026-12-03-23858', 'issue-2026-11-30-24324', 'issue-2026-11-25-49350']);
});

test('Bugs page - A fixed bug shows when, who fixed it and a link to the pull request', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const row = html.match(/<tr data-bug="issue-2026-12-03-23858".*?<\/tr>/s)?.[0] ?? '';

  assert.match(row, /2026-12-03/);
  assert.match(row, /2027-01-05/);
  assert.match(row, /Issue fixer/);
  assert.match(row, new RegExp(`<a href="${PR}">PR #1</a>`));
});

test('Bugs page - A fix that is not an https link is not rendered as one', () => {
  const html = renderBugsPage({ 'issue-2026-12-01-00001': { title: 'T', priority: 'low', status: 'fixed', fixedOn: '2026-12-02', fixedBy: 'developer', fix: 'javascript:alert(1)' } }, ON_MAIN, LINKS);

  assert.doesNotMatch(html, /href="javascript:/);
});

test('Bugs page - Text from bugs.json is escaped', () => {
  const html = renderBugsPage({ 'issue-2026-12-01-00001': { title: '<script>x()</script>', priority: 'low', status: 'open', actual: '<img src=x onerror=y>' } }, ON_MAIN, LINKS);

  assert.doesNotMatch(html, /<script>x\(\)/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;script&gt;x\(\)&lt;\/script&gt;/);
});

test('Bugs page - The drift note says ahead by n, on main, or that it could not check', () => {
  assert.match(text(renderBugsPage(bugs, { ref: REF, mainAhead: 5 }, LINKS)), /Tested eShop: ab10e4c; the fork's main is 5 commits ahead/);
  assert.match(text(renderBugsPage(bugs, { ref: REF, mainAhead: 1 }, LINKS)), /the fork's main is 1 commit ahead/);
  assert.match(text(renderBugsPage(bugs, ON_MAIN, LINKS)), /Tested eShop: ab10e4c, the fork's main\./);
  assert.match(text(renderBugsPage(bugs, { ref: REF, mainAhead: null }, LINKS)), /Tested eShop: ab10e4c; couldn't check how far the fork's main is ahead/);
});

test('Bugs page - parseDrift reads ESHOP_MAIN_AHEAD only when it is a whole number', () => {
  const ahead = (value: string | undefined) => parseDrift({ ESHOP_REF: REF, ESHOP_MAIN_AHEAD: value }).mainAhead;

  assert.equal(ahead('5'), 5);
  assert.equal(ahead('0'), 0);
  for (const value of ['', 'null', '-1', '2.5', undefined]) assert.equal(ahead(value), null, String(value));
  assert.equal(parseDrift({}).ref, 'unknown');
});

test('Bugs page - With no bug yet it says so', () => {
  assert.match(renderBugsPage({}, ON_MAIN, LINKS), /No bug found yet/);
});

test('Bugs page - The header counts obsolete bugs apart from fixed ones, and only when there are some', () => {
  assert.match(text(renderBugsPage(withObsolete, ON_MAIN, LINKS)), /5 tracked by the suite/);
  assert.match(text(renderBugsPage(withObsolete, ON_MAIN, LINKS)), /Outstanding: 3 · Fixed: 1 · Obsolete: 1/);
  assert.doesNotMatch(text(renderBugsPage(bugs, ON_MAIN, LINKS)), /Fixed: 1 · Obsolete/);
});

test('Bugs page - An obsolete bug shows when it closed and a link to the change that removed it', () => {
  const html = renderBugsPage(withObsolete, ON_MAIN, LINKS);
  const row = html.match(/<tr data-bug="issue-2026-12-02-05007".*?<\/tr>/s)?.[0] ?? '';

  assert.match(row, /<span class="pill status-obsolete">Obsolete<\/span>/);
  assert.match(row, /2026-12-29/);
  assert.match(row, new RegExp(`removed in <a href="${REMOVED_BY}">commit 669682e</a>`));
});

test('Bugs page - Status is a coloured pill and colours the start of its row: open red, fixed green, obsolete grey', () => {
  const html = renderBugsPage(withObsolete, ON_MAIN, LINKS);
  const row = (id: string) => html.match(new RegExp(`<tr data-bug="${id}".*?</tr>`, 's'))?.[0] ?? '';

  assert.match(row('issue-2026-11-30-24324'), /^<tr [^>]*class="status-open"/);
  assert.match(row('issue-2026-11-30-24324'), /<span class="pill status-open">Open<\/span>/);
  assert.match(row('issue-2026-12-03-23858'), /^<tr [^>]*class="status-fixed"/);
  assert.match(row('issue-2026-12-03-23858'), /<span class="pill status-fixed">Fixed<\/span>/);
  assert.match(row('issue-2026-12-02-05007'), /^<tr [^>]*class="status-obsolete"/);
});

test('Bugs page - Module, found by and fixed by start with a capital letter', () => {
  const html = renderBugsPage({ 'issue-2026-12-11-00001': { title: 'T', priority: 'medium', status: 'fixed', module: 'assistant-bot', found: 'manual', fixedOn: '2026-12-12', fixedBy: 'developer', fix: PR } }, ON_MAIN, LINKS);
  const row = html.match(/<tr data-bug="issue-2026-12-11-00001".*?<\/tr>/s)?.[0] ?? '';

  assert.match(row, /<td class="nowrap">Assistant bot<\/td>/);
  assert.match(row, /<td class="nowrap">Manual<\/td>/);
  assert.match(row, /<td class="nowrap">Developer<\/td>/);
  assert.match(html, /<option value="assistant-bot">Assistant bot<\/option>/);
});

test('Bugs page - Priority is a coloured arrow beside its name, not a pill: two up for high, one up for medium, one down for low', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const cell = (priority: string) => html.match(new RegExp(`<tr [^>]*data-priority="${priority}"[^>]*>.*?<td class="nowrap priority ${priority}">(.*?)</td>`, 's'))?.[1] ?? '';
  const strokes = (markup: string) => markup.match(/<polyline /g)?.length ?? 0;

  assert.match(cell('high'), /^<svg class="arrow up" [^>]*aria-hidden="true"[\s\S]*<\/svg>High$/, 'the word carries the meaning; the arrow is decoration');
  assert.equal(strokes(cell('high')), 2);
  assert.match(cell('medium'), /^<svg class="arrow up" [\s\S]*<\/svg>Medium$/);
  assert.equal(strokes(cell('medium')), 1);
  assert.match(cell('low'), /^<svg class="arrow down" [\s\S]*<\/svg>Low$/);
  assert.equal(strokes(cell('low')), 1);
  assert.doesNotMatch(html, /<span class="pill (high|medium|low)">/, 'no priority pill');
});

test('Bugs page - The priority quick filters carry the same arrow as the rows', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const button = (priority: string) => html.match(new RegExp(`<button[^>]*data-priority-filter="${priority}"[^>]*>(.*?)</button>`, 's'))?.[1] ?? '';

  assert.match(button('high'), /^<svg class="arrow up" [\s\S]*<\/svg>High <span class="n">1<\/span>$/);
  assert.match(button('low'), /^<svg class="arrow down" [\s\S]*<\/svg>Low <span class="n">1<\/span>$/);
  assert.match(button('all'), /^All open <span class="n">3<\/span>$/);
});
