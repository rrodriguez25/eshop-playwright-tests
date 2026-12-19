import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeCritical } from './critical';
import type { TestRecord } from './types';

let line = 0;
function record(overrides: Partial<TestRecord> = {}): TestRecord {
  line += 1;
  return {
    title: `Ordering › Ordering - Flow ${line}`, file: 'tests/api/ordering.api.spec.ts', line, project: 'api',
    tags: ['@ordering', '@critical'], claims: [], outcome: 'expected', status: 'passed', retries: 0, durationMs: 100,
    knownBug: null, error: null, steps: [], evidence: {}, ...overrides,
  };
}
const BUG = 'issue-2026-12-18-24858';

test('Critical - A run with no critical test has no summary', () => {
  assert.equal(summarizeCritical([record({ tags: ['@ordering'] })]), null);
});

test('Critical - Counts passes, a retry pass included', () => {
  assert.deepEqual(summarizeCritical([record(), record({ outcome: 'flaky', retries: 1 }), record({ tags: ['@ordering'] })]), {
    total: 2, passed: 2, failed: [], knownBugs: [],
  });
});

test('Critical - A present known bug is listed with its bug', () => {
  const excused = record({ knownBug: { bugId: BUG, outcome: 'present' } });

  assert.deepEqual(summarizeCritical([excused]), { total: 1, passed: 0, failed: [], knownBugs: [{ title: excused.title, bug: BUG }] });
});

test('Critical - A failure before the bug showed is a failure', () => {
  const failed = record({ outcome: 'unexpected', status: 'failed', knownBug: { bugId: BUG, outcome: 'present' } });

  assert.deepEqual(summarizeCritical([failed]), { total: 1, passed: 0, failed: [failed.title], knownBugs: [] });
});

test('Critical - Skipped tests are left out', () => {
  assert.deepEqual(summarizeCritical([record(), record({ outcome: 'skipped', status: 'skipped' })]), {
    total: 1, passed: 1, failed: [], knownBugs: [],
  });
});
