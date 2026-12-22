// Checks failures.mjs: the failures Loop B triages, from a run's run-results.json.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./failures.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'failures-'));

function results(tests) {
  const file = join(dir, `results-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, JSON.stringify({ status: 'failed', tests }));
  return file;
}
function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}
const t = (title, file, outcome, status, extra = {}) => ({ title, file, line: 10, project: 'chromium', outcome, status, retries: 0, durationMs: 1000, error: '', steps: [], evidence: {}, ...extra });

const MIXED = [
  t('Catalog › Catalog - Lists items', 'tests/ui/catalog.ui.spec.ts', 'expected', 'passed'),
  t('Catalog › Catalog - Known 500', 'tests/api/catalog.api.spec.ts', 'expected', 'failed'),
  t('Bag › Catalog - Price filter', 'tests/ui/catalog.ui.spec.ts', 'unexpected', 'failed', { error: 'Expected: "$9.99"', steps: ['Open the bag'], evidence: { screenshot: 'a.png' } }),
  t('Bag › Identity - Sign-in link', 'tests/ui/catalog.ui.spec.ts', 'unexpected', 'timedOut'),
];

test('lists only unexpected failures, not passes or known bugs that showed', () => {
  const out = join(dir, 'failures.md');

  const r = run(results(MIXED), out);

  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, '2');
  const md = readFileSync(out, 'utf8');
  assert.match(md, /## Bag › Catalog - Price filter/);
  assert.match(md, /tests\/ui\/catalog\.ui\.spec\.ts:10/);
  assert.match(md, /Expected: "\$9\.99"/);
  assert.match(md, /Open the bag/);
  assert.match(md, /a\.png/);
  assert.doesNotMatch(md, /Known 500|Lists items/);
});

test('files names each failing spec once', () => {
  const r = run('files', results(MIXED));

  assert.equal(r.out, 'tests/ui/catalog.ui.spec.ts');
});

test('a run with no unexpected failure prints 0', () => {
  const out = join(dir, 'none.md');

  const r = run(results(MIXED.slice(0, 2)), out);

  assert.equal(r.out, '0');
});
