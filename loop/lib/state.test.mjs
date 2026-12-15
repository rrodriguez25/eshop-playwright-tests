// Checks state.mjs: a Write run's place, and where a resume starts. Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./state.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-state-'));
let count = 0;

function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}
const fresh = () => join(dir, `state-${++count}.tsv`);

test('set then get reads a value back', () => {
  const file = fresh();

  run('set', file, 'batch=5', 'base=abc123');

  assert.equal(run('get', file, 'batch').out, '5');
  assert.equal(run('get', file, 'base').out, 'abc123');
});

test('a second set changes its keys and keeps the others', () => {
  const file = fresh();
  run('set', file, 'batch=5', 'step=write-started');

  run('set', file, 'step=write', 'writer_session=s-1');

  assert.equal(readFileSync(file, 'utf8'), 'batch\t5\nstep\twrite\nwriter_session\ts-1\n');
});

test('get prints nothing for a missing key or file', () => {
  assert.equal(run('get', fresh(), 'batch').out, '');
});

test('a value may hold = and spaces', () => {
  const file = fresh();

  run('set', file, 'writer_answer=C:/runs/x y/batch-5-write.answer.json', 'note=a=b');

  assert.equal(run('get', file, 'writer_answer').out, 'C:/runs/x y/batch-5-write.answer.json');
  assert.equal(run('get', file, 'note').out, 'a=b');
});

for (const [step, next] of [
  [undefined, 'new-batch'],
  ['pushed', 'new-batch'],
  ['write-started', 'rewrite'],
  ['write', 'review 1'],
  ['review-2:changes-needed', 'fix 2'],
  ['fix-2', 'review 3'],
  ['review-1:pass', 'nits'],
  ['nits', 'nits-review'],
  ['nits-review', 'finish'],
]) {
  test(`next: after ${step ?? 'no step'} a resume starts at ${next}`, () => {
    const file = fresh();
    if (step) run('set', file, `step=${step}`);

    assert.equal(run('next', file).out, next);
  });
}

test('next: a step it does not know is an error, not a guess', () => {
  const file = fresh();
  run('set', file, 'step=something-else');

  const r = run('next', file);

  assert.equal(r.code, 1);
  assert.match(r.err, /something-else/);
});
