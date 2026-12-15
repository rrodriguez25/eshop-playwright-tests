import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestRecord } from './types';
import { categorize, countRun, decideVerdict, formatRate, passRate, publishPlan, type Verdict } from './verdict';

let counter = 0;
function record(overrides: Partial<TestRecord> = {}): TestRecord {
  counter += 1;
  return {
    title: `Suite › Test ${counter}`, file: 'tests/api/a.api.spec.ts', line: counter, project: 'api',
    tags: ['@catalog'], claims: [], outcome: 'expected', status: 'passed', retries: 0, durationMs: 10,
    knownBug: null, error: null, steps: [], evidence: {}, ...overrides,
  };
}
const many = (n: number, overrides: Partial<TestRecord> = {}) => Array.from({ length: n }, () => record(overrides));
const preflight = () => record({ project: 'preflight', tags: ['@suite'] });
const PRESENT = { bugId: 'issue-2026-11-25-49350', outcome: 'present' } as const;

function verdictFor(tests: TestRecord[], extra: Partial<{ expectedTests: number; shards: number; shardsReported: number }> = {}): Verdict {
  return decideVerdict({ tests, expectedTests: extra.expectedTests ?? tests.length, shards: extra.shards ?? 2, shardsReported: extra.shardsReported ?? 2 });
}

test('Verdict - Categories: present known bug first, then Allure-flaky failures, then the rest', () => {
  assert.equal(categorize(record({ outcome: 'expected', status: 'failed', knownBug: PRESENT }), true), 'known-bug');
  assert.equal(categorize(record({ outcome: 'unexpected', status: 'failed' }), true), 'flaky');
  assert.equal(categorize(record({ outcome: 'unexpected', status: 'failed', knownBug: { bugId: 'issue-2026-11-25-49350', outcome: 'regressed' } }), false), 'not-triaged');
  assert.equal(categorize(record({ outcome: 'flaky', retries: 1 }), true), null);
  assert.equal(categorize(record(), false), null);
});

test('Verdict - Pass rate excludes skipped and present known bugs, counts a retry pass as passed and an Allure-flaky failure as failed', () => {
  const flakyFailure = record({ outcome: 'unexpected', status: 'failed' });
  const tests = [
    ...many(8),
    record({ outcome: 'flaky', retries: 1 }),
    flakyFailure,
    ...many(2, { outcome: 'skipped', status: 'skipped' }),
    ...many(3, { outcome: 'expected', status: 'failed', knownBug: PRESENT }),
  ];

  const counts = countRun(tests, new Set([flakyFailure.title]));

  assert.equal(passRate(tests), 0.9);
  assert.deepEqual(counts, { total: 15, passed: 9, failed: 1, knownBugs: 3, flaky: 1, skipped: 2 });
});

test('Verdict - Exactly 90% is GO', () => {
  const tests = [preflight(), ...many(8), ...many(1, { outcome: 'unexpected', status: 'failed' })];

  assert.deepEqual(verdictFor(tests), { kind: 'GO', passRate: 0.9 });
});

test('Verdict - Rate just under 90% is NO-GO and shows 89.9%', () => {
  const tests = [preflight(), ...many(8995), ...many(1004, { outcome: 'unexpected', status: 'failed' })];

  const verdict = verdictFor(tests);

  assert.equal(verdict.kind, 'NO-GO');
  assert.ok(verdict.passRate !== null && verdict.passRate < 0.9);
  assert.equal(formatRate(0.8996), '89.9%');
  assert.equal(formatRate(1), '100%');
  assert.equal(formatRate(0.9), '90%');
  assert.equal(formatRate(0.57), '57%');
});

test('Verdict - Each INCOMPLETE reason', () => {
  const noPreflight = verdictFor(many(5));
  const preflightFailed = verdictFor([record({ project: 'preflight', outcome: 'unexpected', status: 'failed' }), ...many(5)]);
  const shardMissing = verdictFor([preflight(), ...many(5)], { shards: 2, shardsReported: 1 });
  const fewer = verdictFor([preflight(), ...many(5)], { expectedTests: 10 });
  const nothing = verdictFor([preflight(), ...many(2)].map((t) => ({ ...t, outcome: 'skipped' as const, status: 'skipped' as const })));
  const two = verdictFor([preflight(), ...many(5)], { expectedTests: 10, shards: 2, shardsReported: 1 });

  assert.deepEqual(noPreflight, { kind: 'INCOMPLETE', passRate: 1, reasons: ['Preflight did not run'] });
  assert.deepEqual(preflightFailed.kind === 'INCOMPLETE' && preflightFailed.reasons, ['Preflight failed: 1 check(s) failed']);
  assert.deepEqual(shardMissing.kind === 'INCOMPLETE' && shardMissing.reasons, ['1 of 2 shard(s) produced no results']);
  assert.deepEqual(fewer.kind === 'INCOMPLETE' && fewer.reasons, ['6 of 10 tests reported']);
  assert.deepEqual(nothing, { kind: 'INCOMPLETE', passRate: null, reasons: ['Preflight did not run', 'No results count toward the gate'] });
  assert.deepEqual(two.kind === 'INCOMPLETE' && two.reasons, ['1 of 2 shard(s) produced no results', '6 of 10 tests reported']);
});

test('Verdict - A failed preflight makes the run INCOMPLETE even at 100%', () => {
  const verdict = verdictFor([record({ project: 'preflight', outcome: 'unexpected', status: 'failed' }), ...many(200)]);

  assert.equal(verdict.kind, 'INCOMPLETE');
});

const GO: Verdict = { kind: 'GO', passRate: 0.95 };
const INCOMPLETE: Verdict = { kind: 'INCOMPLETE', passRate: 0.95, reasons: ['Preflight did not run'] };

test('Publish plan - A complete main run appends history and updates latest and the badge', () => {
  assert.deepEqual(publishPlan({ isMain: true, isScheduled: true, verdict: { kind: 'NO-GO', passRate: 0.5 } }),
    { appendHistory: true, updateLatest: true, updateBadge: true, measureCoverage: true });
});

test('Publish plan - An INCOMPLETE main run changes nothing but may measure coverage', () => {
  assert.deepEqual(publishPlan({ isMain: true, isScheduled: true, verdict: INCOMPLETE }),
    { appendHistory: false, updateLatest: false, updateBadge: false, measureCoverage: true });
  assert.deepEqual(publishPlan({ isMain: true, isScheduled: false, verdict: INCOMPLETE }),
    { appendHistory: false, updateLatest: false, updateBadge: false, measureCoverage: false });
});

test('Publish plan - A branch run appends nothing', () => {
  assert.deepEqual(publishPlan({ isMain: false, isScheduled: true, verdict: GO }),
    { appendHistory: false, updateLatest: false, updateBadge: false, measureCoverage: false });
});

test('Publish plan - A manual main run measures coverage when asked to, a branch run never does', () => {
  assert.equal(publishPlan({ isMain: true, isScheduled: false, coverageRequested: true, verdict: GO }).measureCoverage, true);
  assert.equal(publishPlan({ isMain: false, isScheduled: false, coverageRequested: true, verdict: GO }).measureCoverage, false);
  assert.equal(publishPlan({ isMain: true, isScheduled: false, isScoped: true, coverageRequested: true, verdict: GO }).measureCoverage, false);
});

test('Publish plan - A scoped run changes nothing, even on main', () => {
  assert.deepEqual(publishPlan({ isMain: true, isScheduled: true, isScoped: true, verdict: GO }),
    { appendHistory: false, updateLatest: false, updateBadge: false, measureCoverage: false });
});

test('Publish plan - A manual main run appends history but does not measure coverage', () => {
  assert.deepEqual(publishPlan({ isMain: true, isScheduled: false, verdict: GO }),
    { appendHistory: true, updateLatest: true, updateBadge: true, measureCoverage: false });
});
