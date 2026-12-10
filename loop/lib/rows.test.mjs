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

test('a file that is not one module report is an error', () => {
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, '[]');

  assert.notEqual(run('done', bad).code, 0);
});
