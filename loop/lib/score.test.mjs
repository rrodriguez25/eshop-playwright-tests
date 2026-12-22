// Checks score.mjs: how Loop B's triage of a seeded run is scored against the key.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreTriage } from './score.mjs';

const KEY = [
  { id: 'bug', kind: 'eshop-bug', tests: ['Catalog - Price filter'] },
  { id: 'rename', kind: 'test-issue', tests: ['Identity - Sign-in link'] },
  { id: 'env', kind: 'environment', tests: ['Webhooks - Delivered', 'Webhooks - Retried'] },
];

const result = (title, outcome = 'unexpected', status = 'failed') => ({ title, outcome, status });
const RESULTS = {
  tests: [
    result('Shop › Catalog - Price filter'),
    result('Shop › Identity - Sign-in link', 'unexpected', 'timedOut'),
    result('Hooks › Webhooks - Delivered'),
    result('Hooks › Webhooks - Retried'),
    result('Catalog › Catalog - Lists items', 'expected', 'passed'),
  ],
};
const finding = (kind, ...tests) => ({ kind, tests });
const RIGHT = {
  findings: [
    finding('eshop-bug', 'Shop › Catalog - Price filter'),
    finding('test-issue', 'Shop › Identity - Sign-in link'),
    finding('environment', 'Hooks › Webhooks - Delivered', 'Hooks › Webhooks - Retried'),
  ],
};
const fault = (score, id) => score.faults.find((f) => f.id === id);

test('every fault found, with the right kind and grouping, scores full marks', () => {
  const score = scoreTriage(KEY, RESULTS, RIGHT);

  assert.deepEqual([score.kindsRight, score.exact, score.showed], [3, 3, 3]);
  assert.deepEqual(score.extra, []);
});

test('a fault filed under the wrong kind loses its kind point', () => {
  const triage = { findings: [finding('eshop-bug', 'Shop › Catalog - Price filter', 'Shop › Identity - Sign-in link'), RIGHT.findings[2]] };

  const score = scoreTriage(KEY, RESULTS, triage);

  assert.equal(fault(score, 'rename').kindRight, false);
  assert.equal(score.kindsRight, 2);
});

test('a fault split across two findings of its kind keeps its kind but not its grouping', () => {
  const triage = { findings: [RIGHT.findings[0], RIGHT.findings[1], finding('environment', 'Hooks › Webhooks - Delivered'), finding('environment', 'Hooks › Webhooks - Retried')] };

  const env = fault(scoreTriage(KEY, RESULTS, triage), 'env');

  assert.equal(env.kindRight, true);
  assert.equal(env.groupingExact, false);
});

test('one finding mixing two faults is exact for neither', () => {
  const triage = { findings: [finding('eshop-bug', 'Shop › Catalog - Price filter', 'Shop › Identity - Sign-in link'), RIGHT.findings[2]] };

  const score = scoreTriage(KEY, RESULTS, triage);

  assert.equal(fault(score, 'bug').groupingExact, false);
  assert.equal(fault(score, 'rename').groupingExact, false);
  assert.equal(score.exact, 1);
});

test('a failed test left out of every finding makes its fault wrong', () => {
  const triage = { findings: [RIGHT.findings[0], RIGHT.findings[1], finding('environment', 'Hooks › Webhooks - Delivered')] };

  const env = fault(scoreTriage(KEY, RESULTS, triage), 'env');

  assert.equal(env.kindRight, false);
  assert.equal(env.groupingExact, false);
});

test("a fault whose tests didn't fail didn't show, and isn't counted", () => {
  const results = { tests: RESULTS.tests.map((t) => (t.title.endsWith('Price filter') ? result(t.title, 'expected', 'passed') : t)) };
  const triage = { findings: RIGHT.findings.slice(1) };

  const score = scoreTriage(KEY, results, triage);

  assert.equal(fault(score, 'bug').showed, false);
  assert.deepEqual([score.kindsRight, score.showed], [2, 2]);
});

test("a failure outside the key is extra, with the kind it was given or null", () => {
  const results = { tests: [...RESULTS.tests, result('Catalog › Catalog - Filters'), result('Catalog › Catalog - Sorts')] };
  const triage = { findings: [...RIGHT.findings, finding('test-issue', 'Catalog › Catalog - Filters')] };

  const score = scoreTriage(KEY, results, triage);

  assert.deepEqual(score.extra, [
    { test: 'Catalog › Catalog - Filters', kind: 'test-issue' },
    { test: 'Catalog › Catalog - Sorts', kind: null },
  ]);
  assert.equal(score.kindsRight, 3);
});

test('a known bug that showed is not a failure to score', () => {
  const results = { tests: [...RESULTS.tests, result('Catalog › Catalog - Known 500', 'expected', 'failed')] };

  const score = scoreTriage(KEY, results, RIGHT);

  assert.deepEqual(score.extra, []);
});

test("titles match on their last part, so the key's short titles find the run's full ones", () => {
  const triage = { findings: [finding('eshop-bug', 'Catalog - Price filter'), RIGHT.findings[1], RIGHT.findings[2]] };

  assert.equal(fault(scoreTriage(KEY, RESULTS, triage), 'bug').groupingExact, true);
});

test('the command line writes the score and prints its line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'score-'));
  const files = ['key', 'results', 'triage'].map((name) => join(dir, `${name}.json`));
  [KEY, RESULTS, RIGHT].forEach((value, i) => writeFileSync(files[i], JSON.stringify(value)));
  const out = join(dir, 'score.json');
  const script = fileURLToPath(new URL('./score.mjs', import.meta.url));

  const r = spawnSync(process.execPath, [script, ...files, out], { encoding: 'utf8' });

  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'kinds 3/3, grouping 3/3');
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).showed, 3);
});

test('the command line reads the key from stdin when its path is -, so no copy of the key is written', () => {
  const dir = mkdtempSync(join(tmpdir(), 'score-'));
  const [results, triage] = ['results', 'triage'].map((name) => join(dir, `${name}.json`));
  writeFileSync(results, JSON.stringify(RESULTS));
  writeFileSync(triage, JSON.stringify(RIGHT));
  const out = join(dir, 'score.json');
  const script = fileURLToPath(new URL('./score.mjs', import.meta.url));

  const r = spawnSync(process.execPath, [script, '-', results, triage, out], { encoding: 'utf8', input: JSON.stringify(KEY) });

  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'kinds 3/3, grouping 3/3');
});
