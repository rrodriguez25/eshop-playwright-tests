import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { evidenceFiles, mergeDuplicateRecords, toTestRecord, workerCount } from './run-results';
import type { TestRecord } from './types';

const ROOT = 'C:/repo';

/** The parts of a TestCase toTestRecord reads; the rest of the interface is never touched. */
function fakeTest(overrides: Partial<{
  titlePath: string[]; tags: string[]; annotations: { type: string; description?: string }[]; outcome: string; file: string;
}> = {}): TestCase {
  const titlePath = overrides.titlePath ?? ['', 'api', 'api/catalog.api.spec.ts', 'Catalog API', 'Catalog - X'];
  const fake = {
    id: 'id-1',
    title: titlePath[titlePath.length - 1] ?? '',
    titlePath: () => titlePath,
    tags: overrides.tags ?? ['@catalog'],
    annotations: overrides.annotations ?? [],
    location: { file: overrides.file ?? `${ROOT}/tests/api/catalog.api.spec.ts`, line: 12, column: 3 },
    outcome: () => overrides.outcome ?? 'expected',
    parent: { project: () => ({ name: titlePath[1] ?? '' }) },
  };
  return fake as unknown as TestCase;
}

function fakeResult(overrides: Partial<{
  status: TestResult['status']; duration: number; annotations: { type: string; description?: string }[];
  errors: { message?: string }[]; steps: { title: string; category: string }[];
  attachments: { name: string; contentType: string; path?: string }[];
}> = {}): TestResult {
  const fake = {
    status: overrides.status ?? 'passed',
    duration: overrides.duration ?? 100,
    annotations: overrides.annotations ?? [],
    errors: overrides.errors ?? [],
    steps: overrides.steps ?? [],
    attachments: overrides.attachments ?? [],
  };
  return fake as unknown as TestResult;
}

test('Run results - Workers are the most worker slots any shard ran at once', () => {
  assert.equal(workerCount([{ parallelIndex: 0 }, { parallelIndex: 4 }, { parallelIndex: 2 }]), 5);
  assert.equal(workerCount([]), null);
});

test('Run results - A record takes the last attempt and counts retries', () => {
  const record = toTestRecord(
    fakeTest({ outcome: 'flaky' }),
    [fakeResult({ status: 'failed', duration: 50 }), fakeResult({ status: 'passed', duration: 70 })],
    {},
    ROOT,
  );

  assert.equal(record.outcome, 'flaky');
  assert.equal(record.status, 'passed');
  assert.equal(record.retries, 1);
  assert.equal(record.durationMs, 70);
  assert.equal(record.project, 'api');
  assert.equal(record.file, 'tests/api/catalog.api.spec.ts');
  assert.equal(record.line, 12);
  assert.deepEqual(record.tags, ['@catalog']);
});

test('Run results - Claims come from scenario annotations', () => {
  const record = toTestRecord(
    fakeTest({ annotations: [
      { type: 'scenario', description: 'CAT-READ-LIST api' },
      { type: 'scenario', description: 'CAT-READ-LIST ui' },
      { type: 'other', description: 'x' },
    ] }),
    [fakeResult()],
    {},
    ROOT,
  );

  assert.deepEqual(record.claims, ['CAT-READ-LIST']);
});

test('Run results - The known-bug annotation is parsed', () => {
  const present = toTestRecord(fakeTest(), [fakeResult({
    annotations: [{ type: 'known-bug', description: 'issue-2026-11-25-49350: present' }],
  })], {}, ROOT);
  const none = toTestRecord(fakeTest(), [fakeResult()], {}, ROOT);

  assert.deepEqual(present.knownBug, { bugId: 'issue-2026-11-25-49350', outcome: 'present' });
  assert.equal(none.knownBug, null);
});

test('Run results - Errors lose ANSI colours and are cut to 4000 characters', () => {
  const coloured = toTestRecord(fakeTest(), [fakeResult({ errors: [{ message: '\u001b[31mExpected\u001b[39m 1' }] })], {}, ROOT);
  const long = toTestRecord(fakeTest(), [fakeResult({ errors: [{ message: 'x'.repeat(5000) }] })], {}, ROOT);
  const none = toTestRecord(fakeTest(), [fakeResult()], {}, ROOT);

  assert.equal(coloured.error, 'Expected 1');
  assert.equal(long.error?.length, 4000);
  assert.equal(none.error, null);
});

test('Run results - Title drops the root, project and file', () => {
  const record = toTestRecord(fakeTest(), [fakeResult()], {}, ROOT);

  assert.equal(record.title, 'Catalog API › Catalog - X');
});

test('Run results - Steps are the top-level test.step titles', () => {
  const record = toTestRecord(fakeTest(), [fakeResult({ steps: [
    { title: 'Open the catalog', category: 'test.step' },
    { title: 'beforeEach hook', category: 'hook' },
    { title: 'Verify the list', category: 'test.step' },
  ] })], {}, ROOT);

  assert.deepEqual(record.steps, ['Open the catalog', 'Verify the list']);
});

test('Run results - Evidence names screenshot and trace by test index', () => {
  const files = evidenceFiles(3, fakeResult({ attachments: [
    { name: 'screenshot', contentType: 'image/png', path: '/tmp/a.png' },
    { name: 'trace', contentType: 'application/zip', path: '/tmp/t.zip' },
    { name: 'screenshot', contentType: 'image/png' },
    { name: 'video', contentType: 'video/webm', path: '/tmp/v.webm' },
  ] }));

  assert.deepEqual(files, [
    { from: '/tmp/a.png', name: '3-screenshot.png', kind: 'screenshot' },
    { from: '/tmp/t.zip', name: '3-trace.zip', kind: 'trace' },
  ]);
});

function plainRecord(overrides: Partial<TestRecord>): TestRecord {
  return {
    title: 'Static users › alice logs in', file: 'tests/preflight/auth.preflight.ts', line: 5, project: 'preflight', tags: ['@suite'],
    claims: [], outcome: 'expected', status: 'passed', retries: 0, durationMs: 10, knownBug: null, error: null, steps: [],
    evidence: {}, ...overrides,
  };
}

test('Run results - A test every shard ran (preflight) is one record, its worst outcome kept', () => {
  const passed = plainRecord({});
  const failed = plainRecord({ outcome: 'unexpected', status: 'failed', error: 'no login' });
  const other = plainRecord({ title: 'Static users › bob logs in', line: 9 });

  const merged = mergeDuplicateRecords([passed, other, failed]);

  assert.deepEqual(merged.map((r) => [r.title, r.outcome]), [['Static users › alice logs in', 'unexpected'], ['Static users › bob logs in', 'expected']]);
  assert.equal(merged[0]?.error, 'no login');
});

test('Run results - The same title in two projects stays two records', () => {
  const merged = mergeDuplicateRecords([plainRecord({ project: 'api' }), plainRecord({ project: 'chromium' })]);

  assert.equal(merged.length, 2);
});
