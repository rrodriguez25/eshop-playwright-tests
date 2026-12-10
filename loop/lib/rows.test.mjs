// Checks rows.mjs: which rows Write mode offers the writer, and the progress count.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./rows.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-rows-'));

function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}

const row = (id, ...states) => ({
  row: { id, kind: 'happy', behaviour: `${id} behaves.` },
  obligations: states.map(([layer, state]) => ({ rowId: id, layer, state })),
});
const report = join(dir, 'report.json');
writeFileSync(report, JSON.stringify({
  rows: [
    row('ORD-READ-A', ['ui', 'missing'], ['api', 'missing']),
    row('ORD-READ-B', ['api', 'covered']),
    row('ORD-VAL-C', ['api', 'blocked'], ['ui', 'missing']),
    row('ORD-VAL-D', ['api', 'missing']),
  ],
}));
const out = join(dir, 'rows.md');
const none = join(dir, 'no-such-file.txt');

test('missing: lists rows that still owe a test, with only the layers they owe', () => {
  const r = run('missing', report, '-', none, out);

  assert.equal(r.out, '3');
  assert.equal(readFileSync(out, 'utf8'), [
    '- ORD-READ-A (ui, api; happy): ORD-READ-A behaves.',
    '- ORD-VAL-C (ui; happy): ORD-VAL-C behaves.',
    '- ORD-VAL-D (api; happy): ORD-VAL-D behaves.',
    '',
  ].join('\n'));
});

test('missing: ids and globs, comma or space separated, narrow the rows', () => {
  assert.equal(run('missing', report, 'ORD-VAL-*', none, out).out, '2');
  assert.equal(run('missing', report, 'ORD-READ-A, ORD-VAL-D', none, out).out, '2');
  assert.equal(run('missing', report, 'ORD-READ', none, out).out, '0', 'a pattern matches whole ids only');
});

test('missing: rows set aside earlier in the run are left out', () => {
  const aside = join(dir, 'aside.txt');
  writeFileSync(aside, 'ORD-READ-A\r\nORD-VAL-D\n');

  assert.equal(run('missing', report, '-', aside, out).out, '1');
  assert.match(readFileSync(out, 'utf8'), /^- ORD-VAL-C /);
});

test('missing: nothing missing writes an empty file and prints 0', () => {
  assert.equal(run('missing', report, 'ORD-READ-B', none, out).out, '0');
  assert.equal(readFileSync(out, 'utf8'), '');
});

test('done: counts covered and blocked obligations', () => {
  assert.equal(run('done', report).out, '2');
});

test('unnamed: lists screens then endpoints no row names, narrowed by patterns', () => {
  const file = join(dir, 'unnamed.json');
  writeFileSync(file, JSON.stringify({
    rows: [],
    unnamedScreens: ['identity:/account/login', 'webapp:/user/login'],
    unnamedEndpoints: ['GET /Account/Login', 'POST /Account/Login'],
  }));

  assert.equal(run('unnamed', file, '-', out).out, '4');
  assert.equal(readFileSync(out, 'utf8'), [
    '- screen identity:/account/login',
    '- screen webapp:/user/login',
    '- endpoint GET /Account/Login',
    '- endpoint POST /Account/Login',
    '',
  ].join('\n'));
  assert.equal(run('unnamed', file, 'webapp:*, POST /Account/Login', out).out, '2');
});

test('unclaimed: lists tests by spec file, marking skipped ones, narrowed by patterns', () => {
  const file = join(dir, 'unclaimed.json');
  writeFileSync(file, JSON.stringify([
    { file: 'tests/ui/login.ui.spec.ts', line: 7, title: 'Login - A', layer: 'ui', skipped: false },
    { file: 'tests/api/identity.api.spec.ts', line: 6, title: 'Identity - B', layer: 'api', skipped: true },
  ]));

  assert.equal(run('unclaimed', file, '-', out).out, '2');
  assert.equal(readFileSync(out, 'utf8'), [
    '- tests/ui/login.ui.spec.ts:7 (ui): Login - A',
    '- tests/api/identity.api.spec.ts:6 (api, skipped): Identity - B',
    '',
  ].join('\n'));
  assert.equal(run('unclaimed', file, 'tests/api/*', out).out, '1');
});

test('unclaimed: anything but a list of tests is an error, not an empty list', () => {
  const file = join(dir, 'overview.json');
  writeFileSync(file, JSON.stringify([{ module: { id: 'catalog' }, rows: [] }]));

  const r = run('unclaimed', file, '-', out);

  assert.notEqual(r.code, 0);
  assert.match(r.err, /isn't scenarios:report --unclaimed --json/);
});

test('a file that is not one module report is an error', () => {
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, '[]');

  assert.notEqual(run('done', bad).code, 0);
});
