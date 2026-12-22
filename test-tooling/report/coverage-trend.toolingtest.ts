import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyPoints, lastDays, windowChange } from './coverage-trend';
import type { CoverageHistoryEntry } from './history';

function day(date: string, scenarios: number | null, covered?: number, owed?: number): CoverageHistoryEntry {
  const counts = covered === undefined || owed === undefined ? {} : { scenariosCovered: covered, scenariosOwed: owed };
  return { date, commit: date, screens: 0.5, endpoints: 0.5, scenarios, ui: 0.5, api: 0.5, ...counts };
}

test('Coverage trend - Daily points keep the last measurement of each day', () => {
  const daily = dailyPoints([
    day('2026-12-10T09:00:00Z', 0.4), day('2026-12-10T15:00:00Z', 0.41), day('2026-12-10T18:00:00Z', 0.42), day('2026-12-11T09:00:00Z', 0.43),
  ]);

  assert.deepEqual(daily.map((d) => d.commit), ['2026-12-10T18:00:00Z', '2026-12-11T09:00:00Z']);
});

test('Coverage trend - A window compares today with the newest day at least N days back', () => {
  const daily = dailyPoints([day('2026-12-01', 0.3), day('2026-12-07', 0.35), day('2026-12-08', 0.4), day('2026-12-15', 0.46)]);

  const change = windowChange(daily, 7);

  assert.equal(change?.from.date, '2026-12-08');
  assert.equal(change?.to.date, '2026-12-15');
  assert.equal(change?.sinceFirst, false);
});

test('Coverage trend - A window longer than the history starts at the oldest day, marked sinceFirst', () => {
  const change = windowChange(dailyPoints([day('2026-12-10', 0.4), day('2026-12-15', 0.46)]), 15);

  assert.equal(change?.from.date, '2026-12-10');
  assert.equal(change?.sinceFirst, true);
});

test('Coverage trend - A history of one day has no window change', () => {
  assert.equal(windowChange(dailyPoints([day('2026-12-15', 0.46)]), 7), null);
  assert.equal(windowChange([], 7), null);
});

test('Coverage trend - Changes are whole percentage points', () => {
  assert.equal(windowChange([day('2026-12-08', 0.4), day('2026-12-15', 0.46)], 7)?.pts, 6);
  assert.equal(windowChange([day('2026-12-08', 0.5), day('2026-12-15', 0.46)], 7)?.pts, -4);
});

test('Coverage trend - pts match the rounded percents a reader sees', () => {
  // 44.4% shows as 44%, 45.6% as 46%: the change must read +2, not the +1 of the raw difference.
  assert.equal(windowChange([day('2026-12-08', 0.444), day('2026-12-15', 0.456)], 7)?.pts, 2);
});

test('Coverage trend - The change is null when either percent is null', () => {
  assert.equal(windowChange([day('2026-12-08', null), day('2026-12-15', 0.46)], 7)?.pts, null);
  assert.equal(windowChange([day('2026-12-08', 0.4), day('2026-12-15', null)], 7)?.pts, null);
});

test('Coverage trend - Counts are null when today has none', () => {
  const change = windowChange([day('2026-12-08', 0.4, 58, 145), day('2026-12-15', 0.46)], 7);

  assert.equal(change?.covered, null);
  assert.equal(change?.owed, null);
  assert.equal(change?.note, null);
  assert.equal(change?.pts, 6);
});

test('Coverage trend - Counts start at the first day that has them when the baseline predates them', () => {
  const change = windowChange([day('2026-12-08', 0.4), day('2026-12-10', 0.42, 60, 150), day('2026-12-15', 0.46, 74, 160)], 7);

  assert.equal(change?.from.date, '2026-12-08');
  assert.deepEqual(change?.covered, { from: 60, to: 74, since: '2026-12-10' });
  assert.deepEqual(change?.owed, { from: 150, to: 160, since: '2026-12-10' });
  assert.equal(change?.note, 'more scenarios tested; catalog grew');
});

test('Coverage trend - Counts only today has give today\'s figure and no note', () => {
  const change = windowChange([day('2026-12-08', 0.4), day('2026-12-15', 0.46, 74, 160)], 7);

  assert.deepEqual(change?.covered, { from: 74, to: 74, since: '2026-12-15' });
  assert.equal(change?.note, null);
  assert.equal(change?.pts, 6);
});

test('Coverage trend - The note names what moved', () => {
  const note = (from: [number, number], to: [number, number]) =>
    windowChange([day('2026-12-08', 0.4, ...from), day('2026-12-15', 0.46, ...to)], 7)?.note;

  assert.equal(note([58, 145], [58, 145]), 'no change');
  assert.equal(note([58, 145], [74, 145]), 'more scenarios tested');
  assert.equal(note([58, 145], [50, 145]), 'fewer scenarios tested (tests skipped, removed or blocked)');
  assert.equal(note([58, 145], [58, 160]), 'catalog grew');
  assert.equal(note([58, 145], [58, 140]), 'rows retired');
  assert.equal(note([58, 145], [74, 160]), 'more scenarios tested; catalog grew');
  assert.equal(note([58, 145], [50, 140]), 'fewer scenarios tested; rows retired');
});

test('Coverage trend - The window gives counts before and after', () => {
  const change = windowChange([day('2026-12-08', 0.4, 58, 145), day('2026-12-15', 0.46, 74, 160)], 7);

  assert.deepEqual(change?.covered, { from: 58, to: 74, since: null });
  assert.deepEqual(change?.owed, { from: 145, to: 160, since: null });
});

test('Coverage trend - Test counts start at the first day that has one, and are null when today lacks one', () => {
  const withTests = (date: string, tests?: number) => ({ ...day(date, 0.4), ...(tests === undefined ? {} : { tests }) });

  assert.deepEqual(windowChange([withTests('2026-12-08', 210), withTests('2026-12-15', 219)], 7)?.tests, { from: 210, to: 219, since: null });
  // The published history: test counts began on 2026-12-16, after the first day measured.
  assert.deepEqual(windowChange([withTests('2026-12-15'), withTests('2026-12-16', 325), withTests('2026-12-17', 330)], 7)?.tests, { from: 325, to: 330, since: '2026-12-16' });
  assert.deepEqual(windowChange([withTests('2026-12-15'), withTests('2026-12-16', 325)], 7)?.tests, { from: 325, to: 325, since: '2026-12-16' });
  assert.equal(windowChange([withTests('2026-12-08', 210), withTests('2026-12-15')], 7)?.tests, null);
});

test('Coverage trend - Last days keeps the days within the window of the newest one', () => {
  const daily = [day('2026-12-01', 0.3), day('2026-12-08', 0.4), day('2026-12-09', 0.41), day('2026-12-15', 0.46)];

  assert.deepEqual(lastDays(daily, 7).map((d) => d.date), ['2026-12-08', '2026-12-09', '2026-12-15']);
  assert.deepEqual(lastDays([], 7), []);
});
