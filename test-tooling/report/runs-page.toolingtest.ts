import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SummaryHistoryEntry } from './history';
import { renderRunsPage, type IncompleteRow, type RunRow } from './runs-page';

const LINKS = { summary: 'https://site/latest/summary/', coverage: 'https://site/coverage/', triage: 'https://site/triage/', bugs: 'https://site/bugs/', keepDays: 14 };

test('Runs page - Links the Bugs page', () => {
  assert.match(renderRunsPage([], LINKS), /<a href="https:\/\/site\/bugs\/">Bugs<\/a>/);
});

test('Runs page - Has a Loop B triage tab', () => {
  assert.match(renderRunsPage([], LINKS), /<a href="https:\/\/site\/triage\/">Loop B triage<\/a>/);
});

function entry(overrides: Partial<SummaryHistoryEntry> = {}): SummaryHistoryEntry {
  return {
    runId: '1', runUrl: 'https://github.com/o/r/actions/runs/1', date: '2026-12-16T09:05:00Z', commit: 'abcdef1234567',
    verdict: 'READY', health: 0.955, counts: { total: 20, passed: 18, failed: 0, knownBugs: 1, flaky: 0, skipped: 1 },
    durationMs: 724_000, flakyTests: [], areas: {}, ...overrides,
  };
}

const row = (overrides: Partial<SummaryHistoryEntry> = {}, summaryHref: string | null = null): RunRow => ({ entry: entry(overrides), summaryHref });

test('Runs page - Lists every run newest first with its readiness, health, counts, duration and commit', () => {
  const html = renderRunsPage([
    row({ runId: '1', date: '2026-12-16T09:05:00Z' }),
    row({ runId: '2', date: '2026-12-17T09:05:00Z', verdict: 'BLOCKED', health: 0.9, counts: { total: 20, passed: 16, failed: 3, knownBugs: 1, flaky: 2, skipped: 0 } }),
  ], LINKS);
  const rows = [...html.matchAll(/<tr data-run="(\d+)">([\s\S]*?)<\/tr>/g)];

  assert.deepEqual(rows.map((m) => m[1]), ['2', '1']);
  const [blocked, ready] = rows.map((m) => m[2] ?? '');
  assert.match(blocked ?? '', /<td>2026-12-17<\/td><td><span class="pill blocked">Blocked<\/span><\/td><td class="num">90%<\/td>/);
  assert.match(blocked ?? '', /<td class="num">20<\/td><td class="num">16<\/td><td class="num">3 <span class="muted small">\(2 flaky\)<\/span><\/td><td class="num">1<\/td><td class="num">0<\/td>/);
  assert.match(ready ?? '', /<span class="pill ready">Ready<\/span><\/td><td class="num">95\.5%<\/td>/);
  assert.match(ready ?? '', /<td class="num">20<\/td><td class="num">18<\/td><td class="num">0<\/td><td class="num">1<\/td><td class="num">1<\/td>/);
  assert.match(ready ?? '', /12m 4s/);
  assert.match(ready ?? '', /<code>abcdef1<\/code>/);
});

test('Runs page - A run links its summary while its folder exists, and always its Actions run', () => {
  const html = renderRunsPage([row({ runId: '1' }, '../runs/2026-12-16-regression-1-1/summary/'), row({ runId: '2' })], LINKS);

  assert.match(html, /<tr data-run="1">[\s\S]*?<a href="\.\.\/runs\/2026-12-16-regression-1-1\/summary\/">summary<\/a> · <a href="https:\/\/github\.com\/o\/r\/actions\/runs\/1">Actions<\/a>/);
  assert.match(html, /<tr data-run="2">(?:(?!<\/tr>)[\s\S])*<td><a href="https:\/\/github\.com\/o\/r\/actions\/runs\/1">Actions<\/a><\/td>/);
});

test('Runs page - Shows a health chart of every run, and a placeholder with no history', () => {
  const html = renderRunsPage([row({ runId: '1' }), row({ runId: '2', verdict: 'BLOCKED', health: 0.8 })], LINKS);
  const empty = renderRunsPage([], LINKS);

  assert.match(html, /<h2>Health of every complete run<\/h2>[\s\S]*?<svg/);
  assert.equal(html.match(/<rect /g)?.length, 2);
  assert.ok(empty.includes('No runs yet'));
  assert.ok(!empty.includes('<table'));
});

test('Runs page - An INCOMPLETE run is listed among the others by date, with its reasons and no health, and stays out of the chart', () => {
  const incomplete: IncompleteRow = {
    entry: {
      runId: '3', runUrl: 'https://github.com/o/r/actions/runs/3', date: '2026-12-17T03:00:00Z', commit: 'fedcba9876543',
      reasons: ['Preflight failed: 1 check(s) failed', '1 of 2 shard(s) produced no results'],
      counts: { total: 10, passed: 6, failed: 4, knownBugs: 0, flaky: 0, skipped: 0 }, durationMs: 60_000, runFolder: 'runs/2026-12-17-regression-3-1',
    },
    summaryHref: '../runs/2026-12-17-regression-3-1/summary/',
  };
  const html = renderRunsPage([row({ runId: '1', date: '2026-12-16T09:05:00Z' }), row({ runId: '2', date: '2026-12-18T09:05:00Z' })], LINKS, [incomplete]);
  const rows = [...html.matchAll(/<tr data-run="(\d+)">([\s\S]*?)<\/tr>/g)];

  assert.deepEqual(rows.map((m) => m[1]), ['2', '3', '1']);
  assert.match(rows[1]?.[2] ?? '', /<td>2026-12-17<\/td><td><span class="pill incomplete">Incomplete<\/span><div class="muted small">Preflight failed: 1 check\(s\) failed<br>1 of 2 shard\(s\) produced no results<\/div><\/td><td class="num">—<\/td>/);
  assert.match(rows[1]?.[2] ?? '', /<a href="\.\.\/runs\/2026-12-17-regression-3-1\/summary\/">summary<\/a> · <a href="https:\/\/github\.com\/o\/r\/actions\/runs\/3">Actions<\/a>/);
  assert.equal(html.match(/<rect /g)?.length, 2, 'the chart has the complete runs only');
});

test('Runs page - Only INCOMPLETE runs: a table and no chart', () => {
  const html = renderRunsPage([], LINKS, [{
    entry: { runId: '3', runUrl: 'u', date: '2026-12-17T03:00:00Z', commit: 'c', reasons: ['Preflight did not run'], counts: { total: 0, passed: 0, failed: 0, knownBugs: 0, flaky: 0, skipped: 0 }, durationMs: 0, runFolder: 'runs/x' },
    summaryHref: null,
  }]);

  assert.ok(html.includes('<table'));
  assert.ok(!html.includes('Health of every complete run'));
  assert.ok(!html.includes('No runs yet'));
});

test('Runs page - Escapes run text and has the report tabs, Regression runs current', () => {
  const html = renderRunsPage([row({ runUrl: 'https://x/"><script>', commit: '<b>c</b>' })], LINKS);

  assert.ok(!html.includes('"><script>') && !html.includes('<b>c'));
  assert.ok(html.includes('<a href="https://site/latest/summary/">Run summary</a>'));
  assert.ok(html.includes('<a href="https://site/coverage/">Coverage Metrics</a>'));
  assert.ok(html.includes('<a href="./" aria-current="page">Regression runs</a>'));
});

test('Runs page - The health chart is drawn wide, so a full-width card does not blow it up', () => {
  const few = renderRunsPage([row({ runId: '1' }), row({ runId: '2' })], LINKS);
  const many = renderRunsPage(Array.from({ length: 100 }, (_, i) => row({ runId: String(i) })), LINKS);

  assert.match(few, /<svg viewBox="0 0 800 130"/);
  assert.match(many, /<svg viewBox="0 0 1000 130"/);
});

test('Runs page - Says how long summaries stay published', () => {
  assert.ok(renderRunsPage([row()], { ...LINKS, keepDays: 30 }).includes('stays published for 30 days'));
});
