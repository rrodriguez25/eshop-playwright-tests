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

const text = (html: string) => html.replace(/<\/?(code|a|span)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('Bugs page - The header counts bugs found and fixed, found by each step and open by priority', () => {
  const page = text(renderBugsPage(bugs, ON_MAIN, LINKS));

  assert.match(page, /4 found by the suite, 1 fixed/);
  assert.match(page, /Found by: 1 mining · 2 writing · 1 triage(?! ·)/);
  assert.match(page, /Open: 1 high · 1 medium · 1 low/);
});

test('Bugs page - A bug without found is counted as not recorded', () => {
  const page = text(renderBugsPage({ ...bugs, 'issue-2026-12-23-00001': { title: 'Old', priority: 'low', status: 'open' } }, ON_MAIN, LINKS));

  assert.match(page, /Found by: 1 mining · 2 writing · 1 triage · 1 not recorded/);
});

test('Bugs page - Lists bugs newest first by the date in their id', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const order = [...html.matchAll(/<tr data-bug="([^"]+)"/g)].map((m) => m[1]);

  assert.deepEqual(order, ['issue-2026-12-22-55742', 'issue-2026-12-03-23858', 'issue-2026-11-30-24324', 'issue-2026-11-25-49350']);
});

test('Bugs page - A fixed bug shows when, who fixed it and a link to the pull request', () => {
  const html = renderBugsPage(bugs, ON_MAIN, LINKS);
  const row = html.match(/<tr data-bug="issue-2026-12-03-23858">.*?<\/tr>/s)?.[0] ?? '';

  assert.match(row, /2026-12-03/);
  assert.match(row, /2027-01-05/);
  assert.match(row, /issue-fixer/);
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
