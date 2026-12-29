import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SummaryHistoryEntry } from './history';
import { renderRunsPage, type RunRow } from './runs-page';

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

  assert.match(html, /<h2>Health of every run<\/h2>[\s\S]*?<svg/);
  assert.equal(html.match(/<rect /g)?.length, 2);
  assert.ok(empty.includes('No runs yet'));
  assert.ok(!empty.includes('<table'));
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
