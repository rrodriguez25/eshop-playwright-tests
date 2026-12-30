import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeCritical, type CriticalFlowInput } from './critical';
import type { TestRecord } from './types';

let line = 0;
function record(overrides: Partial<TestRecord> = {}): TestRecord {
  line += 1;
  return {
    title: `Ordering › Ordering - Flow ${line}`, file: 'tests/api/ordering.api.spec.ts', line, project: 'api',
    tags: ['@ordering', '@critical'], claims: ['ORD-FX-BUY'], outcome: 'expected', status: 'passed', retries: 0, durationMs: 100,
    knownBug: null, error: null, steps: [], evidence: {}, ...overrides,
  };
}
const BUG = 'issue-2026-12-18-24858';
const flow = (id: string, tested = true): CriticalFlowInput => ({ id, module: 'ordering', name: `Name of ${id}`, behaviour: `Behaviour of ${id}`, risk: `Risk of ${id}`, tested });
const FLOWS = [flow('ORD-FX-BUY'), flow('ORD-FX-LAST-UNIT')];
const statuses = (tests: TestRecord[], flows = FLOWS) => summarizeCritical(tests, flows)?.flows.map((f) => [f.id, f.status]);

test('Critical - A run with no critical test has no summary', () => {
  assert.equal(summarizeCritical([record({ tags: ['@ordering'] })], FLOWS), null);
  assert.equal(summarizeCritical([record({ outcome: 'skipped', status: 'skipped' })], FLOWS), null, 'skipped ones ran nothing');
});

test('Critical - Each flow is passing when every test of it that ran passed, a retry pass included', () => {
  const summary = summarizeCritical([record(), record({ outcome: 'flaky', retries: 1 }), record({ claims: ['ORD-FX-LAST-UNIT'] })], FLOWS);

  assert.deepEqual(summary?.flows.map((f) => [f.id, f.status, f.tests.length]), [['ORD-FX-BUY', 'passing', 2], ['ORD-FX-LAST-UNIT', 'passing', 1]]);
  assert.equal(summary?.passing, 2);
  assert.equal(summary?.flows[0]?.risk, 'Risk of ORD-FX-BUY');
});

test('Critical - One failing test makes its flow failing; a present known bug, with no failure, makes it known-bug', () => {
  const failed = record({ outcome: 'unexpected', status: 'failed' });
  const excused = record({ claims: ['ORD-FX-LAST-UNIT'], knownBug: { bugId: BUG, outcome: 'present' } });
  const summary = summarizeCritical([record(), failed, excused], FLOWS);

  assert.deepEqual(summary?.flows.map((f) => [f.id, f.status]), [['ORD-FX-BUY', 'failing'], ['ORD-FX-LAST-UNIT', 'known-bug']]);
  assert.deepEqual(summary?.flows[0]?.tests.map((t) => t.result), ['passed', 'failed']);
  assert.deepEqual(summary?.flows[1]?.tests, [{ title: excused.title, result: 'known-bug', bug: BUG }]);
  assert.equal(summary?.passing, 0);
});

test('Critical - A failure before the bug showed is a failure', () => {
  const failed = record({ outcome: 'unexpected', status: 'failed', knownBug: { bugId: BUG, outcome: 'present' } });

  assert.deepEqual(statuses([failed]), [['ORD-FX-BUY', 'failing'], ['ORD-FX-LAST-UNIT', 'not-run']]);
});

test('Critical - A flow none of whose tests ran is not-run when the suite has one, not-tested when it has none', () => {
  assert.deepEqual(statuses([record()], [flow('ORD-FX-BUY'), flow('ORD-FX-LAST-UNIT'), flow('WHK-FX-PAID', false)]), [
    ['ORD-FX-BUY', 'passing'], ['ORD-FX-LAST-UNIT', 'not-run'], ['WHK-FX-PAID', 'not-tested'],
  ]);
});

test('Critical - Only @critical tests count toward a flow', () => {
  const summary = summarizeCritical([record(), record({ tags: ['@ordering'], outcome: 'unexpected', status: 'failed' })], FLOWS);

  assert.deepEqual(summary?.flows[0]?.tests.map((t) => t.result), ['passed']);
  assert.equal(summary?.flows[0]?.status, 'passing');
});
