import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BugEntry } from './bug-list';
import type { KnownBugRecord } from './summary';
import { applyBugUpdates, parseKnownBugsReport, suggestBugUpdates } from './sync';

const bugs: Record<string, BugEntry> = {
  o1: { title: 'Open one', priority: 'low', status: 'open' },
  o2: { title: 'Open two', priority: 'low', status: 'open' },
  f1: { title: 'Fixed one', priority: 'low', status: 'fixed' },
  f2: { title: 'Fixed two', priority: 'low', status: 'fixed' },
};

const record = (bugId: string, outcome: KnownBugRecord['outcome'], testTitle = 'T'): KnownBugRecord =>
  ({ bugId, outcome, test: testTitle });

test('Bugs sync - Open bug every test sees fixed is suggested as fixed', () => {
  const suggestions = suggestBugUpdates([record('o1', 'looks-fixed', 'A'), record('o1', 'looks-fixed', 'B')], bugs);

  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0]?.action, 'mark-fixed');
  assert.deepEqual(suggestions[0]?.tests, ['A', 'B']);
});

test('Bugs sync - Tests that disagree on a bug are flagged as a conflict', () => {
  const suggestions = suggestBugUpdates([record('o1', 'looks-fixed'), record('o1', 'present')], bugs);

  assert.deepEqual(suggestions.map(s => [s.bugId, s.action]), [['o1', 'conflict']]);
});

test('Bugs sync - Fixed bug that is back is suggested for reopening', () => {
  assert.deepEqual(suggestBugUpdates([record('f1', 'regressed')], bugs).map(s => s.action), ['reopen']);
});

test('Bugs sync - Fixed bug back in one test and stale in another is suggested for reopening', () => {
  const suggestions = suggestBugUpdates([record('f1', 'stale', 'A'), record('f1', 'regressed', 'B')], bugs);

  assert.deepEqual(suggestions.map(s => s.action), ['reopen']);
});

test('Bugs sync - Stale wrapper is suggested for removal', () => {
  assert.deepEqual(suggestBugUpdates([record('f2', 'stale')], bugs).map(s => s.action), ['remove-wrapper']);
});

test('Bugs sync - Bugs the run did not reach get no suggestion', () => {
  assert.deepEqual(suggestBugUpdates([record('o1', 'present'), record('unknown', 'looks-fixed')], bugs), []);
});

test('Bugs sync - Applying suggestions changes only statuses', () => {
  const before = structuredClone(bugs);
  const suggestions = suggestBugUpdates([record('o1', 'looks-fixed'), record('f1', 'regressed'), record('f2', 'stale')], bugs);

  const after = applyBugUpdates(bugs, suggestions, TODAY);

  assert.equal(after.o1?.status, 'fixed');
  assert.equal(after.f1?.status, 'open');
  assert.deepEqual(after.f2, bugs.f2);
  assert.deepEqual(Object.keys(after), Object.keys(bugs));
  assert.deepEqual(bugs, before, 'the input is not mutated');
});

const TODAY = '2026-12-21';
const FIX_URL = 'https://github.com/rrodriguez25/eShop/pull/1';

test('Bugs sync - Marking a bug fixed records today as fixedOn and keeps its fix link', () => {
  const linked: Record<string, BugEntry> = { o1: { title: 'Open one', priority: 'low', status: 'open', fix: FIX_URL } };

  const after = applyBugUpdates(linked, suggestBugUpdates([record('o1', 'looks-fixed')], linked), TODAY);

  assert.deepEqual(after.o1, { title: 'Open one', priority: 'low', status: 'fixed', fix: FIX_URL, fixedOn: TODAY });
});

test('Bugs sync - Reopening a bug drops its fixedOn and fix', () => {
  const fixed: Record<string, BugEntry> = { f1: { title: 'Fixed one', priority: 'low', status: 'fixed', fixedOn: '2026-12-01', fix: FIX_URL } };

  const after = applyBugUpdates(fixed, suggestBugUpdates([record('f1', 'regressed')], fixed), TODAY);

  assert.deepEqual(after.f1, { title: 'Fixed one', priority: 'low', status: 'open' });
});

test('Bugs sync - Report parser reads a known-bugs report', () => {
  const report = parseKnownBugsReport({ status: 'passed', records: [{ bugId: 'o1', outcome: 'present', test: 'T' }] });

  assert.deepEqual(report, { status: 'passed', records: [{ bugId: 'o1', outcome: 'present', test: 'T' }] });
});

test('Bugs sync - Report parser rejects a report with an unknown outcome', () => {
  assert.throws(() => parseKnownBugsReport({ status: 'passed', records: [{ bugId: 'o1', outcome: 'maybe', test: 'T' }] }),
    { message: /invalid record in the known-bugs report/ });
});

test('Bugs sync - Report parser rejects something that is not a report', () => {
  assert.throws(() => parseKnownBugsReport([]), { message: /not a known-bugs report/ });
});
