import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeTempDir } from '../test-support';
import { appendJsonLine, appendJsonLineWithinDays, isCoverageHistoryEntry, pruneJsonLines, readJsonLines, readSummaryHistory, type CoverageHistoryEntry } from './history';

function entry(n: number): CoverageHistoryEntry {
  return { date: `2026-12-${String(n % 28 + 1).padStart(2, '0')}`, commit: `c${n}`, screens: 0.5, endpoints: null, scenarios: 0.4, ui: 0.5, api: 0.3 };
}

test('History - Missing file reads as empty', () => {
  assert.deepEqual(readJsonLines(join(makeTempDir(), 'none.jsonl'), isCoverageHistoryEntry), { entries: [], skipped: 0 });
});

test('History - Appending keeps the last 100 lines', () => {
  const file = join(makeTempDir(), 'deep', 'coverage-history.jsonl');

  for (let n = 1; n <= 105; n++) appendJsonLine(file, entry(n));

  const { entries } = readJsonLines(file, isCoverageHistoryEntry);
  assert.equal(entries.length, 100);
  assert.equal(entries[0]?.commit, 'c6');
  assert.equal(entries.at(-1)?.commit, 'c105');
});

test('History - A malformed line is skipped', () => {
  const file = join(makeTempDir(), 'coverage-history.jsonl');
  appendJsonLine(file, entry(1));
  appendFileSync(file, '{"date":"2026-12-02","comm\n');
  appendFileSync(file, '{"date":"2026-12-03"}\n');
  appendJsonLine(file, entry(4));

  const { entries, skipped } = readJsonLines(file, isCoverageHistoryEntry);

  assert.equal(skipped, 2);
  assert.deepEqual(entries.map((e) => e.commit), ['c1', 'c4']);
});

test('History - Pruning keeps the newest lines of any file', () => {
  const file = join(makeTempDir(), 'history.jsonl');
  writeFileSync(file, ['a', 'b', 'c', 'd'].map((x) => JSON.stringify({ x })).join('\n') + '\n');

  pruneJsonLines(file, 2);

  assert.equal(readFileSync(file, 'utf8'), '{"x":"c"}\n{"x":"d"}\n');
});

test('History - A coverage entry is read with or without its scenario counts', () => {
  assert.equal(isCoverageHistoryEntry({ ...entry(1), scenariosCovered: 5, scenariosOwed: 10 }), true);
  assert.equal(isCoverageHistoryEntry(entry(1)), true);
  assert.equal(isCoverageHistoryEntry({ ...entry(1), scenariosOwed: '10' }), false);
  assert.equal(isCoverageHistoryEntry({ ...entry(1), tests: 219 }), true);
  assert.equal(isCoverageHistoryEntry({ ...entry(1), tests: '219' }), false);
});

test('History - Appending within days drops entries older than the window', () => {
  const file = join(makeTempDir(), 'coverage-history.jsonl');

  for (const date of ['2026-01-01', '2026-03-01', '2026-05-10']) appendJsonLineWithinDays(file, { ...entry(1), date, commit: date }, 120);

  const { entries } = readJsonLines(file, isCoverageHistoryEntry);
  assert.deepEqual(entries.map((e) => e.commit), ['2026-03-01', '2026-05-10']);
});

test('History - Appending within days keeps a line it cannot date', () => {
  const file = join(makeTempDir(), 'coverage-history.jsonl');
  appendFileSync(file, '{"date":"2026-12-02","comm\n');

  appendJsonLineWithinDays(file, { ...entry(1), date: '2026-12-15' }, 120);

  assert.equal(readJsonLines(file, isCoverageHistoryEntry).skipped, 1);
});

const SUMMARY_BASE = {
  runId: '1', runUrl: 'https://example.test/runs/1', date: '2026-12-01T06:00:00Z', commit: 'abc',
  durationMs: 1000, flakyTests: [], areas: {},
};

test('History - An old GO/NO-GO line is converted from its counts', () => {
  const file = join(makeTempDir(), 'summary-history.jsonl');
  appendJsonLine(file, { ...SUMMARY_BASE, verdict: 'NO-GO', passRate: 0.978, counts: { total: 100, passed: 90, failed: 2, knownBugs: 8, flaky: 0, skipped: 0 } });

  const { entries, skipped } = readSummaryHistory(file);

  assert.equal(skipped, 0);
  assert.equal(entries[0]?.verdict, 'BLOCKED');
  assert.equal(entries[0]?.health, 0.9);
  assert.equal(entries[0] !== undefined && 'passRate' in entries[0], false);
});

test('History - A new line is read as it is', () => {
  const file = join(makeTempDir(), 'summary-history.jsonl');
  const line = { ...SUMMARY_BASE, verdict: 'READY', health: 0.95, counts: { total: 20, passed: 19, failed: 0, knownBugs: 1, flaky: 0, skipped: 0 } };
  appendJsonLine(file, line);
  appendJsonLine(file, { ...line, runFolder: 'runs/2026-12-17-regression-2-1' });

  const { entries } = readSummaryHistory(file);
  assert.deepEqual(entries[0], line);
  assert.equal(entries[1]?.runFolder, 'runs/2026-12-17-regression-2-1');
});

test('History - A summary line of neither shape is skipped', () => {
  const file = join(makeTempDir(), 'summary-history.jsonl');
  appendJsonLine(file, { ...SUMMARY_BASE, verdict: 'MAYBE', health: 0.5, counts: {} });
  appendJsonLine(file, { ...SUMMARY_BASE, verdict: 'GO', passRate: 1 });

  assert.deepEqual(readSummaryHistory(file), { entries: [], skipped: 2 });
});
