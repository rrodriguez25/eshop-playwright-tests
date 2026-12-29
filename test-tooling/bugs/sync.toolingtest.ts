import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBugs, type BugEntry } from './bug-list';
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

test('Bugs sync - A bug every test sees fixed is suggested for confirming, with what to run', () => {
  const suggestions = suggestBugUpdates([record('o1', 'looks-fixed', 'A'), record('o1', 'looks-fixed', 'B')], bugs);

  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0]?.action, 'confirm-fixed');
  assert.match(suggestions[0]?.reason ?? '', /pnpm bugs:fix/);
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

test('Bugs sync - Applying suggestions only reopens', () => {
  const before = structuredClone(bugs);
  const suggestions = suggestBugUpdates([record('o1', 'looks-fixed'), record('f1', 'regressed'), record('f2', 'stale')], bugs);

  const after = applyBugUpdates(bugs, suggestions);

  assert.deepEqual(after.o1, bugs.o1);
  assert.equal(after.f1?.status, 'open');
  assert.deepEqual(after.f2, bugs.f2);
  assert.deepEqual(Object.keys(after), Object.keys(bugs));
  assert.deepEqual(bugs, before, 'the input is not mutated');
});

const FIX_URL = 'https://github.com/rrodriguez25/eShop/pull/1';

test('Bugs sync - applyBugUpdates leaves a looks-fixed bug open', () => {
  const linked: Record<string, BugEntry> = { o1: { title: 'Open one', priority: 'low', status: 'open', fix: FIX_URL } };

  const after = applyBugUpdates(linked, suggestBugUpdates([record('o1', 'looks-fixed')], linked));

  assert.deepEqual(after.o1, linked.o1);
});

test('Bugs sync - Reopening drops fixedOn, fixedBy and fix', () => {
  const fixed: Record<string, BugEntry> = { 'issue-2026-12-01-00001': { title: 'Fixed one', priority: 'low', status: 'fixed', fixedOn: '2026-12-01', fixedBy: 'developer', fix: FIX_URL } };

  const after = applyBugUpdates(fixed, suggestBugUpdates([record('issue-2026-12-01-00001', 'regressed')], fixed));

  assert.deepEqual(after['issue-2026-12-01-00001'], { title: 'Fixed one', priority: 'low', status: 'open' });
  assert.doesNotThrow(() => parseBugs(after));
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
