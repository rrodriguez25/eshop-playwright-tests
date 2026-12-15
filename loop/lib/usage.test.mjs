// Checks usage.mjs: reading Claude's 5-hour and weekly usage from a headless `/usage` result.
// Run with `pnpm test:loop`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = fileURLToPath(new URL('./usage.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'loop-usage-'));

function parse(name, content) {
  const file = join(dir, `${name}.json`);
  writeFileSync(file, content);
  const r = spawnSync(process.execPath, [script, 'parse', file], { encoding: 'utf8' });
  return { code: r.status, lines: r.stdout.split('\n').filter(Boolean) };
}
const result = (text) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: text });

test('parse: reads the 5-hour and the weekly line', () => {
  const r = parse('both', result([
    'You are currently using your subscription to power your Claude Code usage',
    '',
    'Current session: 13% used · 14m of 5h · resets Dec 15, 2:20pm (America/Toronto)',
    'Current week (all models): 30% used · day 2 of 7 · resets Dec 21, 5am (America/Toronto)',
  ].join('\n')));

  assert.equal(r.code, 0);
  assert.deepEqual(r.lines, [
    '5-hour\t13\tDec 15, 2:20pm (America/Toronto)',
    'weekly\t30\tDec 21, 5am (America/Toronto)',
  ]);
});

test('parse: a line without a reset time keeps its percentage', () => {
  const r = parse('no-reset', result('Current session: 91% used · 4h of 5h'));

  assert.deepEqual(r.lines, ['5-hour\t91\t-']);
});

test('parse: a percentage above 100 is not a clear reading', () => {
  const r = parse('over', result('Current session: 140% used · resets 4am (America/Toronto)'));

  assert.deepEqual(r.lines, []);
});

test('parse: text with neither line prints nothing', () => {
  const r = parse('other', result('Usage is shown in the app.'));

  assert.equal(r.code, 0);
  assert.deepEqual(r.lines, []);
});

// usage_gate in run-agent.sh, with a stand-in `claude` on PATH that prints a /usage result.
const lib = fileURLToPath(new URL('.', import.meta.url));
const bash = process.env.CLAUDE_CODE_GIT_BASH_PATH
  || (process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash');

function gate(usageText, stopPct) {
  const run = mkdtempSync(join(dir, 'gate-'));
  const bin = join(run, 'bin');
  spawnSync(bash, ['-c', `mkdir -p "$1"`, '-', bin]);
  writeFileSync(join(run, 'usage.json'), result(usageText));
  writeFileSync(join(bin, 'claude'), `#!/usr/bin/env bash\ncat "${join(run, 'usage.json').replace(/\\/g, '/')}"\n`, { mode: 0o755 });
  const script = [
    'source "$LIB/common.sh"; source "$LIB/run-agent.sh"',
    'RUN_DIR="$RUN"; LOOP_USAGE_STOP_PCT=$PCT',
    'if usage_gate batch-5; then echo "go"; else echo "stop: $USAGE_STOP"; fi',
  ].join('\n');
  const r = spawnSync(bash, ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, LIB: lib, RUN: run, PCT: String(stopPct), PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` },
  });
  return r.stdout.trim().split('\n');
}
const LINES = (session, week) => [
  `Current session: ${session}% used · 4h of 5h · resets 4am (America/Toronto)`,
  `Current week (all models): ${week}% used · day 2 of 7 · resets Dec 21, 5am (America/Toronto)`,
].join('\n');

test('usage_gate: below the limit logs both windows and goes on', () => {
  const out = gate(LINES(40, 30), 85);

  assert.match(out[0], /Claude usage \(batch-5\): 5-hour 40% \(resets 4am \(America\/Toronto\)\), weekly 30%/);
  assert.equal(out.at(-1), 'go');
});

test('usage_gate: at the limit stops and names the window and its reset', () => {
  const out = gate(LINES(85, 30), 85);

  assert.equal(out.at(-1), "stop: Claude's 5-hour usage is at 85% (limit 85%), resets 4am (America/Toronto)");
});

test('usage_gate: the weekly window stops it too', () => {
  const out = gate(LINES(10, 92), 85);

  assert.equal(out.at(-1), "stop: Claude's weekly usage is at 92% (limit 85%), resets Dec 21, 5am (America/Toronto)");
});

test('usage_gate: text it cannot read goes on', () => {
  const out = gate('Usage is shown in the app.', 85);

  assert.match(out[0], /couldn't read it; going on without the check/);
  assert.equal(out.at(-1), 'go');
});

test('usage_gate: 0 turns the check off', () => {
  const out = gate(LINES(99, 99), 0);

  assert.deepEqual(out, ['go']);
});

test('parse: a file that is not JSON prints nothing and exits 0', () => {
  const r = parse('broken', '');

  assert.equal(r.code, 0);
  assert.deepEqual(r.lines, []);
});
