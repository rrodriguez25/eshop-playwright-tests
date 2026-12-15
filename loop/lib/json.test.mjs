// Checks json.mjs: reading a headless result, and filling a prompt template.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./json.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-json-'));

function run(...args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}

test('result: a success with an answer writes the answer and prints its status', () => {
  const file = join(dir, 'ok.json');
  const answer = join(dir, 'ok.answer.json');
  writeFileSync(file, JSON.stringify({
    subtype: 'success', is_error: false, total_cost_usd: 0.5, num_turns: 12,
    permission_denials: [{}], structured_output: { status: 'pass', findings: [] },
  }));
  assert.equal(run('result', file, answer).out, 'success\tfalse\tpass\t0.5\t12\t1\t-');
  assert.deepEqual(JSON.parse(readFileSync(answer, 'utf8')), { status: 'pass', findings: [] });
});

test('result: a turn limit has no answer and keeps its subtype', () => {
  const file = join(dir, 'turns.json');
  const answer = join(dir, 'turns.answer.json');
  writeFileSync(file, JSON.stringify({ subtype: 'error_max_turns', is_error: true, num_turns: 3, permission_denials: [] }));
  assert.equal(run('result', file, answer).out, 'error_max_turns\ttrue\t-\t0\t3\t0\t-');
  assert.equal(existsSync(answer), false);
});

test('result: output that is not JSON reads as no-json', () => {
  const file = join(dir, 'empty.json');
  writeFileSync(file, '');
  assert.equal(run('result', file, join(dir, 'empty.answer.json')).out, 'no-json\ttrue\t-\t0\t0\t0\t-');
});

test('result: a usage-limit refusal prints usage_limit_reached', () => {
  const file = join(dir, 'limit.json');
  writeFileSync(file, JSON.stringify({
    subtype: 'success', is_error: true, api_error_status: 429, api_error: 'usage_limit_reached',
    result: "You've hit your 5-hour limit · resets 4am (America/Toronto)",
    num_turns: 21, total_cost_usd: 0.59, permission_denials: [{}],
  }));
  assert.equal(run('result', file, join(dir, 'limit.answer.json')).out, 'success\ttrue\t-\t0.59\t21\t1\tusage_limit_reached');
});

test('render: fills values and @file contents', () => {
  const template = join(dir, 't.md');
  const notes = join(dir, 'notes.md');
  const out = join(dir, 'out.md');
  writeFileSync(template, 'Module {{module}}.\n{{notes}}\n');
  writeFileSync(notes, 'Only the checkout rows.\n\n');
  assert.equal(run('render', template, out, 'module=basket', `notes=@${notes}`).code, 0);
  assert.equal(readFileSync(out, 'utf8'), 'Module basket.\nOnly the checkout rows.\n');
});

test('render: a placeholder left unfilled is an error', () => {
  const template = join(dir, 'gap.md');
  writeFileSync(template, '{{module}} {{notes}}');
  const r = run('render', template, join(dir, 'gap.out.md'), 'module=basket');
  assert.notEqual(r.code, 0);
  assert.match(r.err, /unfilled placeholders .*\{\{notes\}\}/);
});

test('get: prints a string as it is, other values as JSON, and nothing when absent', () => {
  const file = join(dir, 'answer.json');
  writeFileSync(file, JSON.stringify({ status: 'pass', findings: [{ a: 1 }] }));

  assert.equal(run('get', file, 'status').out, 'pass');
  assert.equal(run('get', file, 'findings').out, '[{"a":1}]');
  assert.equal(run('get', file, 'reason').out, '');
});
